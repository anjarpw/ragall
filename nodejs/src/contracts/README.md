# Contracts

The interfaces the library is written against. Seeding, retrieval, merging and the MCP server depend on these, not on Postgres or Transformers.js, so you can replace any implementation with your own.

## The idea

An **anchor** is one retrievable piece of a source, such as one chunk of a file. The contracts split the work around it: keeping its text, finding it in different ways, and ordering what was found.

```mermaid
flowchart LR
    subgraph store [Keeping anchors]
        Ext["ExternalSourceRepo<br/>the text"]
        Src["SourceAnchorRepo<br/>the anchor"]
        Src --> Ext
    end
    subgraph find [Finding anchors]
        BM25["BM25AnchorRepo"]
        Meta["MetadataAnchorRepo"]
        Vec["VectorAnchorRepo"]
        Graph["GraphAnchorRepo"]
    end
    Emb["Embedder"] --> Vec
    Emb --> Graph
    find -->|ranked anchor ids| Merger
    Merger -->|ids| Src
    Src -->|anchors with text| Reranker
```

| Interface | File | Question it answers | Current implementation |
| --- | --- | --- | --- |
| `Embedder` | [`embedder.ts`](embedder.ts) | What is the vector of this text? | [`TransformersEmbedder`](../libraries/embedder/transformersEmbedder.ts) |
| `ExternalSourceRepo` | [`repository.ts`](repository.ts) | What is the text under this key? | [`FileExternalSourceRepo`](../libraries/externalSource/fileExternalSourceRepo.ts) |
| `SourceAnchorRepo` | [`repository.ts`](repository.ts) | What is this anchor? | [`PostgresSourceAnchorRepo`](../repo/postgres/postgresSourceAnchorRepo.ts) |
| `BM25AnchorRepo` | [`repository.ts`](repository.ts) | Which anchors have these words? | [`PostgresBM25AnchorRepo`](../repo/postgres/postgresBM25AnchorRepo.ts) |
| `MetadataAnchorRepo` | [`repository.ts`](repository.ts) | Which anchors have these keys and values? | [`PostgresMetadataAnchorRepo`](../repo/postgres/postgresMetadataAnchorRepo.ts) |
| `VectorAnchorRepo` | [`repository.ts`](repository.ts) | Which anchors mean something like this? | [`PostgresVectorAnchorRepo`](../repo/postgres/postgresVectorAnchorRepo.ts) |
| `GraphAnchorRepo` | [`repository.ts`](repository.ts) | Which anchors are connected, and how? | [`PostgresGraphAnchorRepo`](../repo/postgres/postgresGraphAnchorRepo.ts) |
| `Merger` | [`merger.ts`](merger.ts) | How do several ranked lists become one? | [`RRFMerger`](../merger/rrfMerger.ts), [`ExcludeMerger`](../merger/excludeMerger.ts) |
| `Reranker` | [`reranker.ts`](reranker.ts) | How relevant is each of these to the query? | [`CrossEncoderReranker`](../libraries/crossEncoder/crossEncoderReranker.ts). A second one, for testing: [`OllamaReranker`](../../../samples/kid_science_studies/ollamaReranker.mts) |

Each section below gives the **contract** (what any implementation should do) and the **use** (who calls it, and when). Details that belong to one implementation, such as how Postgres falls back from HNSW, are in [`repo/postgres/README.md`](../repo/postgres/README.md). The data types are in [`models/anchor.ts`](../models/anchor.ts).

## `Embedder`

```ts
embed(text: string): Promise<Vector>
```

**Contract**

- The vector's size must match the vector columns of the database (384 for the default model).
- Use the same model for indexing and for searching. Vectors from different models cannot be compared.

**Use**

- At seeding, `VectorStoreManager` ([`indexStoreManagers.ts`](../ingestion/seeding/indexStoreManagers.ts)) embeds each anchor's text.
- At search time, the vector and graph repositories embed the query themselves, so callers pass plain text.
- Before adding graph connections, you embed each `descriptionVector` yourself.

To use another model or a hosted embedding API, implement this one method.

## `ExternalSourceRepo`

Where the source text lives. The database holds only the key and a hash of the text.

```ts
get(sourceTypeKey, sourceKey): Promise<string | undefined>
list(sourceTypeKey, sourceKeys): Promise<Record<string, string>>
set(sourceTypeKey, sourceKey, source): Promise<boolean>
```

**Contract**

- `sourceKey` is free text: a path, a URL, a row id. The implementation decides what it means.
- A source that does not exist is not an error: `get` returns `undefined`, and `list` leaves the key out of its result.
- `set` returns `false` when the source could not be stored.

**Use**

You rarely call it directly. `PostgresSourceAnchorRepo` takes one in its constructor and calls it to read and write text. Implement it to keep text where you already have it: object storage, a CMS, an application table. The file version keeps it at `<rootDir>/<sourceTypeKey>/<sourceKey>`.

## `SourceAnchorRepo`

The anchor itself. Every other repository refers to anchors by id, and this is how an id becomes something readable.

```ts
get(anchorId)               // anchor with its source text
getWithoutSource(anchorId)  // anchor only
list(anchorIds)
listWithoutSource(anchorIds)
set(anchor): Promise<boolean>
```

**Contract**

- The `...WithoutSource` methods skip the external store, so use them when ids and keys are enough.
- `set` creates or updates the anchor and its text, and returns `false` if the text could not be stored.

The current implementation also does this, and callers can notice it:

- `get` and `getWithoutSource` throw for an unknown id. `list` and `listWithoutSource` leave it out and keep the order of the others.
- `list` also leaves out anchors whose text is gone, and warns. Text that has changed since it was stored is returned with a warning.
- One source key belongs to one anchor. `sourceHash` is computed on `set`, whatever you pass.

**Use**

- At seeding, [`AnchorStoreManager`](../ingestion/seeding/anchorStoreManager.ts) calls `set` first, because the index repositories need the anchor to exist.
- At retrieval, the `source` step turns ids into text, the `determined` step checks a fixed list of ids, and the `rerank` step loads what it is about to score.

## Index repositories

`BM25AnchorRepo`, `MetadataAnchorRepo`, `VectorAnchorRepo` and `GraphAnchorRepo` each add one way of finding an anchor. They have the same rhythm:

- **Write** (`upsert`, or `appendNewConnections` for graphs) after the anchor exists.
- **Search**, optionally limited to `whitelistAnchorIds`. This is how one retrieval step narrows the result of the one before it. An empty whitelist matches nothing in the Postgres implementations.
- **Remove** what you added.

You do not have to use all of them. Seed and search only the ones that suit your data.

Where a method takes `type: AND_OR`, `"AND"` requires every term and `"OR"` requires any.

### `BM25AnchorRepo`

```ts
listByKeywords(keywords, type, whitelistAnchorIds?)
upsert(anchor)          // keywords: { word: count }
remove(anchorId)
getStats(terms)         // totalChunks, avgLength, docFreq per term
getAvailableBM25Keywords(substr)
```

**Contract**

- It **matches**, it does not rank. It returns the matching anchors with their keywords, and `getStats` supplies what is needed to score them.
- `getAvailableBM25Keywords` returns the stored keywords containing `substr`, ignoring case, in order. `""` returns all.
- Keywords are stored as given. Tokenize documents and queries the same way.

**Use**

`BM25StoreManager` counts the words of a text and upserts them. `BM25Retrieval` (step `bm25`) calls `listByKeywords` and `getStats`, then ranks. The MCP tool `bm25_keywords` uses `getAvailableBM25Keywords` so an agent can see which words exist before searching.

### `MetadataAnchorRepo`

```ts
listByKeyValues(tuples, type, whitelistAnchorIds?)  // tuples: { key, value? }
upsert(anchor)                                      // metadata: { key: [values] }
remove(anchorId)
getAvailableMetadataKeys()
getAvailableMetadata(keys?)
```

**Contract**

- A tuple without a `value` matches any value of that key.
- Matching is a filter, not a ranking.
- `getAvailableMetadataKeys` returns every key in order, each with an empty list. `getAvailableMetadata` returns the values of the given keys, or of all keys, and leaves unknown keys out.

**Use**

`MetadataStoreManager` writes what your `extract` function reads out of a source. `MetadataRetrieval` (step `metadata`) filters, and keeps the previous ranking when it narrows an earlier step. The MCP tools `metadata_keys` and `metadata_values` use the two listing methods.

### `VectorAnchorRepo`

```ts
list(query, threshold, limit, method, whitelistAnchorIds?)
upsert(anchor)   // vector
remove(anchorId)
```

**Contract**

- Takes the query as text and returns the most similar anchors, best first, at most `limit`.
- `threshold` is a similarity from -1 to 1. Nothing below it is returned.
- `method` is `"HNSW"` (approximate, uses an index) or `"COMPUTE"` (exact, compares everything).
- The Postgres implementation throws when removing the vector of an anchor that has none.

**Use**

`VectorStoreManager` embeds and upserts. `VectorRetrieval` (step `vector`) searches.

### `GraphAnchorRepo`

An anchor holds connections to other anchors. Each is a `GraphVertex`: `vertexId`, `toAnchorId`, `weight`, `tag`, `description` and `descriptionVector`. `weight` is from -1 to 1.

```ts
listByVertexDescription(query, threshold, limit, method, whitelistAnchorIds?)
listByVertexTag(tags, type, whitelistAnchorIds?)
getItselfAndItsNeighbors(anchorId)
transverse(anchorId, top, maxDepth, threshold)
appendNewConnections(anchorId, vertices)
removeConnections(anchorId, vertexIds)
```

**Contract**

- Finds anchors by what a connection means (`description`), by what kind it is (`tag`), or by following it.
- `threshold` in `listByVertexDescription` is a similarity from -1 to 1. Nothing below it is returned.
- `transverse` returns the `top` anchors with the highest effective weight: the weights of the connections on the way, multiplied. It follows connections whose own weight is **above** `threshold` (and above 0), at most `maxDepth` in a row, and does not return the starting anchor. To implement it, use [`transverse()`](../libraries/graph/transverse.ts), which only needs the links from an id.
- `appendNewConnections` adds to the existing connections, `removeConnections` takes away only the anchor's own. Both return the anchor.
- In the Postgres implementation connections are one-way, and appending is all or nothing: it fails on a repeated `vertexId`, a repeated target and tag, or a target that does not exist.

**Use**

`GraphRetrieval` provides the steps `graph:description`, `graph:tag`, `graph:neighbors` and `graph:transverse`. A typical pipe finds a few anchors by vector or keywords, then expands them to their neighbors.

There is no graph store manager in [`seeding/`](../ingestion/seeding/). Deciding which anchors relate is up to you: embed each description, then call `appendNewConnections`.

## `Merger`

```ts
merge(sorts: Record<string, string[]>): Promise<string[]>
```

**Contract**

- The input maps a pipe key to its anchor ids, best first.
- The output is a ranked list, best first, containing only ids that appear in the input. Returning any other id makes the merge step throw.
- It works on ids and ranks only: no scores and no text. That lets it combine searches whose scores cannot be compared.

**Use**

The `merge` step ([`merge.ts`](../retrieval/merge.ts)) runs several named pipes on the same input in parallel, passes their results here, then removes duplicates and keeps the top `topK`. The `exclude` step is a shorthand for the same thing.

- `RRFMerger` is for hybrid search: an id gets `1 / (k + rank)` from every list it is in, so ids found by several searches rise.
- `ExcludeMerger` returns what the other pipes found, minus what the named pipes found.

To add your own, make it available to the step catalog the way these two do, with a static `getMergerGenerator()`.

## `Reranker`

```ts
rerank(query: string, items: SourceAnchor[]): Promise<RankedAnchor[]>
```

**Contract**

- Receives anchors **with their text** and scores each against the query.
- Returns them with a `retrieval` of `{ method: "rerank", query, rank }`.
- `rank` is from -1 to 1. The `rerank` step filters on it (`minRank`), so a custom reranker should use the same scale. The cross-encoder maps its raw score with `tanh((score - neutralScore) / 2)`.
- Do not read a rank as a probability. `neutralScore` is 0 unless you set it, where the model says "as likely relevant as not", but on content unlike its training data good answers can score far lower. [The benchmark](../../../samples/kid_science_studies/benchmark/RESULTS.md) measures it for one set of lessons.

**Use**

The `rerank` step ([`rerankRetrieval.ts`](../retrieval/rerankRetrieval.ts)) goes after a cheaper search or merge: it loads the text of the previous ids, reranks them, then filters, sorts and keeps the top `topK`. It is slower than the searches before it, so give it a short list.

## `BM25Stats`

Not an interface to implement, but the data `getStats` returns:

| Field | Meaning |
| --- | --- |
| `totalChunks` | Anchors that have keywords |
| `avgLength` | Their average length in words |
| `docFreq` | For each asked term, how many of them contain it |

## Putting them together

```ts
const embedder = new TransformersEmbedder();
const sources = new PostgresSourceAnchorRepo(db, new FileExternalSourceRepo(dir));

const vectors = new PostgresVectorAnchorRepo(db, embedder);
const keywords = new PostgresBM25AnchorRepo(db);
const reranker = new CrossEncoderReranker();
```

See [`registerSteps.ts`](../samples/registerSteps.ts) for the full wiring and [`retrieveFromSeed.ts`](../samples/retrieval/retrieveFromSeed.ts) for a pipe that merges vector and keyword search, then reranks.
