# SQLite repositories

The SQLite implementation of the repositories in [`contracts/repository.ts`](../../contracts/repository.ts):
one file, no server and no extra package. It uses Node's built-in `node:sqlite`, so it needs
**Node 22.13 or later**, where Node still prints an `ExperimentalWarning` to stderr.

The tables, and how the repositories behave, are the same as for Postgres: see the
[Postgres README](../postgres/README.md). This page covers what is different.

## Getting started

```ts
// the paths are relative to src/
import { DEFAULT_EMBEDDER_DIMENSIONS, TransformersEmbedder } from "./libraries/embedder/transformersEmbedder.js"
import { openSqlite } from "./repo/sqlite/db.js"
import { createSchema } from "./repo/sqlite/schema.js"
import { SqliteSourceAnchorRepo } from "./repo/sqlite/sqliteSourceAnchorRepo.js"
import { SqliteVectorAnchorRepo } from "./repo/sqlite/sqliteVectorAnchorRepo.js"

const db = openSqlite("ragall.db") // or ":memory:"
createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS }) // safe at every start

const sources = new SqliteSourceAnchorRepo(db, myExternalSourceRepo) // yours to implement
const vectors = new SqliteVectorAnchorRepo(db, new TransformersEmbedder())
```

| Postgres                     | SQLite                     |
| ---------------------------- | -------------------------- |
| `PostgresSourceAnchorRepo`   | `SqliteSourceAnchorRepo`   |
| `PostgresVectorAnchorRepo`   | `SqliteVectorAnchorRepo`   |
| `PostgresBM25AnchorRepo`     | `SqliteBM25AnchorRepo`     |
| `PostgresMetadataAnchorRepo` | `SqliteMetadataAnchorRepo` |
| `PostgresGraphAnchorRepo`    | `SqliteGraphAnchorRepo`    |

## What is different from Postgres

**Vector search is always exact**
- SQLite has no vector index. `"HNSW"` is accepted, but every search compares every candidate, like `"COMPUTE"`.
- The time grows with the number of vectors. With 384 dimensions, one search took about 0.15 s for 10,000 vectors
  and 1.7 s for 100,000 on a development laptop. Beyond that, use Postgres.

**Queries block the process**
- `node:sqlite` is synchronous: while a query runs, nothing else in the process does. The methods still return promises.

**Several processes**
- They can share the file if it is on a local disk. They can read during a write, and a write waits up to 5 seconds for another.
- `openSqlite` sets this up. If you open the database yourself, keep foreign keys on (Node's default), or deleting an
  anchor leaves its rows in the indexes.

**Smaller things**
- `weight` is stored in double precision, vectors in single precision.
- Text is ordered by its bytes, not by a language's rules.
- Errors are worded differently, for example when a connection already exists.

## Changing the schema

Edit [`schema.sql`](schema.sql). `{{dimensions}}` stands for the vector size. `createSchema` only creates what is
missing, so a change to an existing table needs a migration of your own.
