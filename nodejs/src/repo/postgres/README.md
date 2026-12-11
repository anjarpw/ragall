# Postgres repositories

The Postgres + [pgvector](https://github.com/pgvector/pgvector) implementation of the repositories in
[`contracts/repository.ts`](../../contracts/repository.ts).

## The idea

An **anchor** is one retrievable piece of a source, such as one chunk of a file. The `anchors` table says
which piece it is, and each other table adds one way of finding it:

```mermaid
erDiagram
    anchors ||--o| vector_anchors : "similar meaning"
    anchors ||--o{ bm25_anchors : "keywords"
    anchors ||--o{ metadata_anchors : "key-value filters"
    anchors ||--o{ graph_vertex_anchors : "connections from"
    anchors ||--o{ graph_vertex_anchors : "connections to"
```

An anchor can be in any number of these indexes, including none. Deleting its row in `anchors`
deletes its rows everywhere else, including the connections that point to it.

The **source text is not in the database**. An anchor holds only a type and a key, and your
`ExternalSourceRepo` turns those into text.

## Which repository does what

| Repository                   | Table                  | Finds anchors by                                | Writes with                                    |
| ---------------------------- | ---------------------- | ----------------------------------------------- | ---------------------------------------------- |
| `PostgresSourceAnchorRepo`   | `anchors`              | id                                              | `set`                                          |
| `PostgresVectorAnchorRepo`   | `vector_anchors`       | similarity to a query                           | `upsert`, `remove`                             |
| `PostgresBM25AnchorRepo`     | `bm25_anchors`         | keywords                                        | `upsert`, `remove`                             |
| `PostgresMetadataAnchorRepo` | `metadata_anchors`     | keys and values                                 | `upsert`, `remove`                             |
| `PostgresGraphAnchorRepo`    | `graph_vertex_anchors` | connection description or tag, or by neighbours | `appendNewConnections`, `removeConnections`    |

## Getting started

You need a Postgres server where the `vector` extension is available.

```ts
import pg from "pg"
// the paths are relative to src/
import { DEFAULT_EMBEDDER_DIMENSIONS, TransformersEmbedder } from "./libraries/embedder/transformersEmbedder.js"
import { createSchema } from "./repo/postgres/schema.js"
import { PostgresSourceAnchorRepo } from "./repo/postgres/postgresSourceAnchorRepo.js"
import { PostgresVectorAnchorRepo } from "./repo/postgres/postgresVectorAnchorRepo.js"

const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
await createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS }) // safe at every start

const sources = new PostgresSourceAnchorRepo(db, myExternalSourceRepo) // yours to implement
const embedder = new TransformersEmbedder()
const vectors = new PostgresVectorAnchorRepo(db, embedder)

// 1. the anchor first: every index needs it to exist
const anchor = { anchorId: "a1", sourceTypeKey: "file", sourceKey: "notes.md#0", sourceHash: "", enrichedSource: "" }
const text = "Postgres can search vectors with pgvector."
await sources.set({ ...anchor, structure: { source: text } })

// 2. then add it to the indexes you want
await vectors.upsert({ ...anchor, structure: { vector: await embedder.embed(text) } })

// 3. search: the hits carry no text, so load it by id
const hits = await vectors.list("vector database", 0.3, 5, "HNSW") // query, threshold (-1 to 1), limit, method
const found = await sources.list(hits.map(hit => hit.anchorId))
```

## Tables

[`schema.sql`](schema.sql) is the exact definition. [`schema.ts`](schema.ts) runs it, filling in the vector size.

### `anchors`

| Column            | Notes                                       |
| ----------------- | ------------------------------------------- |
| `id`              | primary key                                 |
| `source_type_key` | which kind of source, e.g. `file`           |
| `source_key`      | which piece of it, e.g. `notes.md#0`        |
| `source_hash`     | SHA-256 of the text when it was set         |
| `enriched_source` | optional extra data; `NULL` is read as `""` |

`(source_type_key, source_key)` is unique: one source key is one anchor.

### `vector_anchors`: at most one row per anchor

| Column      | Notes                                      |
| ----------- | ------------------------------------------ |
| `anchor_id` | primary key, references `anchors`          |
| `vector`    | HNSW index, cosine similarity (-1 to 1)    |

### `bm25_anchors`: one row per anchor and keyword

| Column      | Notes                                   |
| ----------- | --------------------------------------- |
| `anchor_id` | references `anchors`                    |
| `keyword`   | compared as is: no lowercasing/stemming |
| `count`     | times the keyword occurs, above 0       |

Primary key: `(keyword, anchor_id)`.

### `metadata_anchors`: one row per anchor, key and value

| Column      | Notes                |
| ----------- | -------------------- |
| `anchor_id` | references `anchors` |
| `key`       |                      |
| `value`     |                      |

Primary key: `(key, value, anchor_id)`, so a key can have several values.

### `graph_vertex_anchors`: one row per connection

| Column               | Notes                           |
| -------------------- | ------------------------------- |
| `vertex_id`          | primary key                     |
| `from_anchor_id`     | references `anchors`            |
| `to_anchor_id`       | references `anchors`            |
| `tag`                | the kind of connection          |
| `weight`             | from -1 to 1                    |
| `description`        | what the connection means       |
| `description_vector` | the description, embedded, HNSW |

Connections are **one-way**, and searches follow an anchor's outgoing ones. Two anchors can have several
connections, as long as the tags differ: `(from_anchor_id, to_anchor_id, tag)` is unique.

## Behaviour worth knowing

**Sources**
- `set` writes the text through `ExternalSourceRepo`, then the anchor. It computes `source_hash` itself and ignores the one you pass.
- `set` fails if the source key already belongs to another anchor.
- When loading, an anchor whose source is missing is left out of `list` (`get` throws). A source that changed since it was set only logs a warning.

**Writing to the indexes**
- The anchor must already exist.
- `upsert` replaces everything the index had for that anchor. `remove` clears it and keeps the anchor.

**Keywords and metadata**
- Search is exact, not fuzzy: a keyword, key or value must be written as stored.
- To see what is stored: `getAvailableBM25Keywords(substr)` (keywords containing `substr`, ignoring case), `getAvailableMetadataKeys()` and `getAvailableMetadata(keys?)`. None of them has a limit.

**Vectors**
- `dimensions` must match your embedding model. `createSchema` never alters an existing table, so changing the size means migrating or recreating the vector columns.
- Index and search with the same model. An all-zero vector is rejected.

**Search method**

`PostgresVectorAnchorRepo.list` and `PostgresGraphAnchorRepo.listByVertexDescription` take a `method`:

| `method`    | How                      | Result      |
| ----------- | ------------------------ | ----------- |
| `"COMPUTE"` | compares every candidate | exact       |
| `"HNSW"`    | searches the HNSW index  | approximate |

`"HNSW"` is a preference. It computes instead when:
- there is a whitelist, or the limit is above 40
- the index gives fewer anchors than the limit (for connections: the nearest 40 belong to too few anchors)

The retrieval steps take it as the `method` param. It defaults to `"HNSW"` for `vector` and `"COMPUTE"` for `graph:description`.

**Whitelists**
- `whitelistAnchorIds` restricts a search to those anchors. Leaving it out searches everything; an empty list returns nothing.

## Changing the schema

Edit `schema.sql`. Semicolons are only for ending statements, and `{{dimensions}}` stands for the vector size.
`createSchema` only creates what is missing, so a change to an existing table needs a migration of your own.
