# Models

The data types that move between the [repositories](../contracts/README.md), the retrieval
steps and the pipes. These are types only: there is no behaviour here.

An **anchor** is one retrievable piece of a source, for example one chunk of a file.

| File                     | What is in it                                                          |
| ------------------------ | ---------------------------------------------------------------------- |
| [source.ts](source.ts)   | `SourceKey`: which source something is                                 |
| [anchor.ts](anchor.ts)   | The anchor in all its forms, and the small value types used with it    |
| [rank.ts](rank.ts)       | Empty. Nothing imports it                                              |

## The idea

Every anchor has the same base. Two things vary:

- `structure`: **what is stored** about the anchor. It depends on the kind of index.
- `retrieval`: **how the anchor was found**. It depends on the search or step that returned it.

```mermaid
flowchart LR
    K["SourceKey<br/>sourceTypeKey, sourceKey"] --> B["AnchorBase&lt;T&gt;<br/>+ anchorId, sourceHash,<br/>enrichedSource, structure: T"]
    B --> R["RetrievedAnchorBase&lt;A, T&gt;<br/>+ retrieval: T"]
```

## SourceKey

```ts
type SourceKey = {
    sourceTypeKey: string // external type key, e.g. "DIR/medical_record"
    sourceKey: string     // external source, e.g. "cardiology/a.md"
}
```

The source text is not part of the anchor in the database. An `ExternalSourceRepo` turns these
two keys into the text.

## AnchorBase

```ts
type AnchorBase<T = {}> = SourceKey & {
    anchorId: string
    sourceHash: string
    enrichedSource: string
    structure: T
}
```

| Field            | Meaning                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `anchorId`       | Identifies the anchor                                                                        |
| `sourceHash`     | SHA-256 of the source when it was indexed, used to notice that it has changed since          |
| `enrichedSource` | Extra text about the source, added by a `ContentEnricher` while seeding. `""` when there is none |
| `structure`      | The kind-specific data, below                                                                |

## Structures: what is stored

| Type             | `structure`                       | What it is for                                    |
| ---------------- | --------------------------------- | ------------------------------------------------- |
| `SourceAnchor`   | `{ source: string }`              | The text itself                                   |
| `BM25Anchor`     | `{ keywords: BM25Map }`           | Keyword search: each keyword and its count        |
| `MetadataAnchor` | `{ metadata: Metadata }`          | Filtering by key and value                        |
| `VectorAnchor`   | `{ vector: Vector }`              | Similarity search                                 |
| `GraphAnchor`    | `{ vertices: GraphVertex[] }`     | Connections from this anchor to other anchors     |

Each is stored by its own repository. See [contracts](../contracts/README.md) and the
[Postgres implementation](../repo/postgres/README.md).

### GraphVertex

Despite the name, a `GraphVertex` is a **connection**: it goes from the anchor that holds it to
`toAnchorId`.

| Field               | Meaning                                                  |
| ------------------- | -------------------------------------------------------- |
| `vertexId`          | Identifies the connection                                |
| `toAnchorId`        | The anchor it points to                                  |
| `weight`            | How strong it is, from -1 to 1                           |
| `tag`               | A label, searched by `search:tag`                        |
| `description`       | What the connection means, in text                       |
| `descriptionVector` | Its embedding, searched by `search:vector-vertices`      |

## Retrievals: how it was found

A retrieved anchor is an anchor plus a `retrieval` field. `retrieval.method` says which kind it
is, so checking it narrows the type.

```ts
type RetrievedAnchorBase<A extends AnchorBase, T extends TRetrieval> = A & { retrieval: T }
type AnyRetrievedAnchor = RetrievedAnchorBase<AnchorBase, TRetrieval> // what a pipe step returns
```

| `method`                 | Type                        | What `retrieval` also carries      | Produced by                                                                   |
| ------------------------ | --------------------------- | ---------------------------------- | ----------------------------------------------------------------------------- |
| `anchorId`               | `RetrievedBaseAnchor`       |                                    | `SourceAnchorRepo`, without the source (`structure` is `{}`)                  |
| `anchorId`               | `RetrievedSourceAnchor`     |                                    | `SourceAnchorRepo`, with the source                                           |
| `search:keywords`        | `RetrievedBM25Anchor`       | `search`, `found` (keyword counts) | `BM25AnchorRepo`                                                              |
| `search:params`          | `RetrievedMetadataAnchor`   | `search`, `found` (matched tuples) | `MetadataAnchorRepo`                                                          |
| `search:vector`          | `RetrievedVectorAnchor`     | `search`, `similarity` (-1 to 1)   | `VectorAnchorRepo`                                                            |
| `search:vector-vertices` | `RetrievedGraphAnchor`      | `search`                           | `GraphAnchorRepo`, search by description                                      |
| `search:tag`             | `RetrievedGraphAnchor`      | `search`, `type`, `found`          | `GraphAnchorRepo`, search by tag                                              |
| `traverse:fromAnchorId`  | `RetrievedGraphAnchor`      | `fromAnchorId`                     | `GraphAnchorRepo`, the anchor and its neighbors                               |
| `transverse`             | `RetrievedGraphAnchor`      | `fromAnchorId`, `effectiveWeight`, `depth` | `GraphAnchorRepo`, anchors reached over several connections   |
| `rerank`                 | `RankedAnchor`              | `query`, `rank` (-1 to 1)          | [CrossEncoderReranker](../libraries/crossEncoder/crossEncoderReranker.ts)     |
| `merge`                  | `RetrievedFusedAnchor`      | `merger`, `contributions`          | [merge step](../retrieval/merge.ts)                                           |
| `determined`             | `RetrievedDeterminedAnchor` |                                    | [determined step](../retrieval/determinedRetrieval.ts), ids given by the caller |

`contributions` has one entry for each pipe that found the anchor: `pipeKey`, `rank` (its
position in that pipe's results, starting at 1) and that pipe's `retrieval`.

## Value types

| Type            | Definition                                        | Meaning                                                                |
| --------------- | ------------------------------------------------- | ---------------------------------------------------------------------- |
| `SignedNorm`    | `number`                                          | -1 to 1: similarity, rank, weight, threshold                           |
| `UnsignedNorm`  | `number`                                          | 0 to 1. Not used anywhere yet                                          |
| `Vector`        | `number[]`                                        | An embedding                                                           |
| `SearchMethod`  | `"HNSW" \| "COMPUTE"`                             | Search the index (approximate), or compare every candidate (exact)     |
| `VectorSearch`  | `{ query, threshold, topK, method }`              | What a vector search was asked to do. `threshold` is -1 to 1           |
| `AND_OR`        | `"AND" \| "OR"`                                   | Must everything searched for match, or at least one                    |
| `BM25Map`       | `Record<string, number>`                          | Keyword to count                                                       |
| `Metadata`      | `Record<string, string[]>`                        | Key to its values                                                      |
| `MetadataTuple` | `{ key: string, value?: string }`                 | One condition to search for. Without `value`, any value of the key     |

## Behaviour worth knowing

- `SignedNorm` ranges from -1 to 1 and `UnsignedNorm` from 0 to 1. The types do not enforce
  this: both are a plain `number`. The `threshold` and `minRank` params of a pipe step are
  checked when the pipe is built, and the Postgres schema checks `weight`.
- `VectorSearch.method` is the method that was asked for. A `"HNSW"` search may have fallen back
  to computing.
- `retrieval` holds only the latest way an anchor was found. A pipe keeps the earlier ones in
  `chronologicalRetrievalMap`.
- A merged anchor is the one from the first pipe that found it, with `retrieval` replaced. Its
  `structure` is whatever that pipe returned.
- A search with `search:vector-vertices` does not report a similarity.
