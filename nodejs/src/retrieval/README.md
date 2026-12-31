# Retrieval

Every retrieval strategy is a **step**: it takes the anchor ids of the step before it, and returns anchors, best
first. Steps are chained into a [pipe](../libraries/pipe/pipe.ts), which is plain data, so an application or an LLM
can choose them, order them and set their params for each question.

## Structure

### The folder

```text
retrieval/
├── vectorRetrieval.ts       vector                     search by meaning
├── bm25Retrieval.ts         bm25                       search by keywords
├── metadataRetrieval.ts     metadata                   search by key and value
├── graphRetrieval.ts        graph:description          search by what connections say
│                            graph:tag                  search by connection tags
│                            graph:neighbors            follow connections
│                            graph:transverse           follow connections several steps, by weight
├── rerankRetrieval.ts       rerank                     reorder with a reranker
├── merge.ts                 merge                      run pipes side by side and combine them
├── exclude.ts               exclude                    remove what other steps find
├── determinedRetrieval.ts   determined                 start from a given list of ids
├── sourceRetrieval.ts       source                     load the text, or leave it out
└── params.ts                shared params: basedOnPrevious, topK, method, AND/OR
```

### From class to result

Each file has a class that takes what it needs in its constructor, and hands out a
[`StepGenerator`](../libraries/generator/generator.ts). A generator describes one kind of step and builds it.

```mermaid
flowchart LR
    Repo["repository<br/>(contracts/)"] -->|constructor| Retrieval["retrieval class<br/>e.g. VectorRetrieval"]
    Retrieval -->|"getStepGenerator()"| Gen["StepGenerator<br/>identifier, description,<br/>params schema, samples"]
    Gen -->|register| Catalog["StepCatalog"]
    Data["SerializedStep[]<br/>{ identifier, params }"] -->|parseSteps| Catalog
    Catalog -->|"validate params, build"| Step["Step<br/>params + run(previousIds)"]
    Step --> Pipe["Pipe.run()"]
    Pipe --> Result["anchorIds +<br/>retrieval history"]
```

`Merge` and `Exclude` take the `StepCatalog` instead of a repository, because their params contain other steps.
`GraphRetrieval` has `getStepGenerators()`, which returns its four.

[`registerSteps()`](../samples/registerSteps.ts) builds and registers every step and merger on Postgres.

### What each step reads

```mermaid
flowchart LR
    vector --> V[VectorAnchorRepo]
    bm25 --> B[BM25AnchorRepo]
    metadata --> M[MetadataAnchorRepo]
    connections["graph:description<br/>graph:tag<br/>graph:neighbors<br/>graph:transverse"] --> G[GraphAnchorRepo]
    source --> S[SourceAnchorRepo]
    determined --> S
    rerank --> S
    rerank --> R[Reranker]
    merge --> C[StepCatalog]
    exclude --> C
```

The interfaces are described in [contracts](../contracts/README.md).

## The steps at a glance

| Step | Works on | Order of the result | `topK` default |
|---|---|---|---|
| [`vector`](#vector) | everything, or previous | similarity | 10 |
| [`bm25`](#bm25) | everything, or previous | BM25 score | 10 |
| [`metadata`](#metadata) | everything, or previous | no ranking | none |
| [`graph:description`](#graphdescription) | everything, or previous | similarity | 10 |
| [`graph:tag`](#graphtag) | everything, or previous | number of matching tags, then weight | none |
| [`graph:neighbors`](#graphneighbors) | previous only | follows the previous order | none |
| [`graph:transverse`](#graphtransverse) | previous only | follows the previous order, then effective weight | 10 per previous anchor |
| [`rerank`](#rerank) | previous only | reranker's rank | 5 |
| [`merge`](#merge) | its own pipes | the merger's | 10 |
| [`exclude`](#exclude) | previous only | previous order | none |
| [`determined`](#determined) | its own list | the list's order | none |
| [`source`](#source) | previous only | previous order | none |

"Previous only" steps return nothing when they receive no anchors.

## How anchors flow through a pipe

A typical hybrid search, as in [the retrieval sample](../samples/retrieval/retrieveFromSeed.ts):

```mermaid
flowchart TB
    Q([question]) --> VEC
    Q --> KW
    subgraph MERGE ["step 1: merge"]
        VEC["vector<br/>topK 20"] --> RRF["rrf merger<br/>topK 20"]
        KW["bm25<br/>topK 20"] --> RRF
    end
    RRF -->|"up to 20 ids"| RER["step 2: rerank<br/>topK 5"]
    RER --> OUT(["5 anchors with their text"])
```

```ts
const steps: SerializedStep[] = [
    {
        identifier: "merge",
        description: "",
        params: {
            pipes: {
                meaning: [{ identifier: "vector", description: "", params: { query, topK: 20, basedOnPrevious: false } }],
                keywords: [{ identifier: "bm25", description: "", params: { keywords, topK: 20, basedOnPrevious: false } }],
            },
            merger: { identifier: "rrf", description: "", params: {} },
            topK: 20,
        },
    },
    { identifier: "rerank", description: "", params: { query, topK: 5 } },
]

const { anchorIds, chronologicalRetrievalMap } = await new Pipe(...catalog.parseSteps(steps)).run()
```

`description` is ignored when steps are parsed.

- Steps run in order. Each receives the ids returned by the one before it, de-duplicated, best first.
- The result is what the **last** step returns.
- `chronologicalRetrievalMap[anchorId]` holds how each step found that anchor, oldest first.
- `run(initialAnchorIds)` gives the first step something to work on.

### Narrowing and widening

`basedOnPrevious` decides whether a search narrows the previous results or ignores them.

| `basedOnPrevious` | Searches | With no previous anchors |
|---|---|---|
| `true` | only within the previous step's anchors | finds nothing |
| `false` | everything | searches everything |

```mermaid
flowchart LR
    A["metadata<br/>year = 2024"] -->|ids| B["vector<br/>basedOnPrevious: true"]
    B --> C(["similar in meaning<br/>AND from 2024"])
```

## Shared params

Defined in [params.ts](./params.ts).

| Param | Type | Meaning |
|---|---|---|
| `basedOnPrevious` | boolean, required | see above |
| `topK` | positive integer | the most anchors to return |
| `method` | `"HNSW"` or `"COMPUTE"` | HNSW is fast but approximate, COMPUTE is exact. HNSW computes anyway when `basedOnPrevious` is true or `topK` is above 40 |
| `type` | `"AND"` or `"OR"` | AND needs all of them to match, OR any of them |

Similarities and ranks are from -1 to 1 (`SignedNorm`). Params are validated by `StepCatalog.parseSteps`, with
messages written for an LLM to act on.

## Each step

### vector

[vectorRetrieval.ts](./vectorRetrieval.ts) · semantic search: anchors similar in meaning to the query.

| Param | Default |
|---|---|
| `query` | required |
| `threshold` | 0: the minimum similarity, from -1 to 1 |
| `topK` | 10 |
| `method` | `"HNSW"` |
| `basedOnPrevious` | required |

Good for questions worded differently from the text. Weak on exact names and codes.

### bm25

[bm25Retrieval.ts](./bm25Retrieval.ts) · keyword search, scored with BM25 (k1 = 1.2, b = 0.75).

| Param | Default |
|---|---|
| `keywords` | required, at least one. Repeats are dropped |
| `type` | `"OR"` |
| `topK` | 10 |
| `basedOnPrevious` | required |

```mermaid
flowchart LR
    K[keywords] --> L["listByKeywords"]
    K --> S["getStats"]
    L --> Score["score each anchor"]
    S --> Score
    Score --> T["sort, keep topK"]
```

Good for exact names and codes. Misses synonyms. Tokenize the keywords the same way as when seeding, or they will
not match.

### metadata

[metadataRetrieval.ts](./metadataRetrieval.ts) · filters by key and value. It does not score or limit.

| Param | Default |
|---|---|
| `metadataTuples` | required, at least one `{ key, value? }`. Without `value`, any value of the key matches |
| `type` | `"AND"` |
| `basedOnPrevious` | required |

With `basedOnPrevious: true` it works as a filter that keeps the previous order. With `false` the order says nothing
about relevance, so follow it with a step that ranks.

### graph:description

[graphRetrieval.ts](./graphRetrieval.ts) · finds anchors that have an outgoing connection whose description is
similar in meaning to the query.

| Param | Default |
|---|---|
| `query` | required |
| `threshold` | 0: the minimum similarity, from -1 to 1 |
| `topK` | 10 |
| `method` | `"COMPUTE"` |
| `basedOnPrevious` | required |

### graph:tag

[graphRetrieval.ts](./graphRetrieval.ts) · finds anchors by the tags of their outgoing connections. Anchors matching
more tags come first.

| Param | Default |
|---|---|
| `tags` | required, at least one |
| `type` | `"OR"` |
| `basedOnPrevious` | required |

### graph:neighbors

[graphRetrieval.ts](./graphRetrieval.ts) · takes no params. Returns each previous anchor and the anchors it connects
to. This is the step that brings in anchors a search would not find by itself.

Connections are one-way:

```mermaid
flowchart LR
    A((A)) --> B((B))
    A --> C((C))
    D((D)) --> A
    E((E)) --> F((F))
    E --> B
```

For previous anchors `[A, E]`, the result is `A, B, C, E, F`: neighbors of a better anchor come first, here B and C
in the order of their connection weights. `D` is left out, because its connection points *to* A.

### graph:transverse

[graphRetrieval.ts](./graphRetrieval.ts) · follows connections further than `graph:neighbors`, the strongest first.
Returns each previous anchor, then the anchors it leads to with the highest **effective weight**: the weights of the
connections on the way, multiplied.

| Param | Default | |
|---|---|---|
| `topK` | 10 | the most anchors to add for each previous anchor |
| `maxDepth` | 10 | the most connections in a row |
| `threshold` | 0 | only connections whose own weight is above this are followed |

It keeps a list of the best `topK` so far. Again and again, it visits the heaviest one not visited yet: it adds what
that one connects to, reorders the list, and cuts it to `topK`. It ends when all of the list is visited.

```mermaid
flowchart LR
    S((S)) -- 0.7 --> A((A))
    S -- 0.5 --> B((B))
    S -- 0.3 --> C((C))
    A -- 0.9 --> D((D))
    A -- 0.5 --> E((E))
    D -- 1 --> F((F))
```

From `S` with `topK` 4 (✓ is visited):

| Visit | The list after it |
|---|---|
| S | A 0.7, B 0.5, C 0.3 |
| A | A 0.7 ✓, D 0.63, B 0.5, E 0.35. C falls out |
| D | A 0.7 ✓, D 0.63 ✓, F 0.63, B 0.5. E falls out |
| F, then B | nothing new, so `A, D, F, B` is the result |

An anchor that is reached in several ways counts once, with its highest effective weight. Equal weights are ordered
by the number of connections, so if all weights are 1, the nearest anchors come first.

### rerank

[rerankRetrieval.ts](./rerankRetrieval.ts) · scores the previous anchors against the query again, by reading their
text.

| Param | Default |
|---|---|
| `query` | required |
| `minRank` | -1, which keeps everything. From -1 to 1 |
| `topK` | 5 |

More accurate than the searches but slow, so use it on a short list. It finds no new anchors. The result carries the
source text.

### merge

[merge.ts](./merge.ts) · runs two or more pipes and combines their results.

| Param | Default |
|---|---|
| `pipes` | required: at least two, each a name and a non-empty list of steps |
| `merger` | `{ identifier, params }`, default `rrf` |
| `topK` | 10 |

```mermaid
flowchart LR
    IN["previous ids"] --> P1["pipe 'a'<br/>step, step, ..."]
    IN --> P2["pipe 'b'<br/>step, ..."]
    P1 -->|ranked ids| MG{merger}
    P2 -->|ranked ids| MG
    MG --> OUT["topK anchors"]
```

- Every pipe receives the same previous ids, and they run in parallel.
- Pipes can contain `merge` again.
- Each result records where it came from:
  `{ method: "merge", merger, contributions: [{ pipeKey, rank, retrieval }] }`, with `rank` starting at 1.

#### Mergers

Mergers live in [merger/](../merger) and are registered separately from steps.

| Merger | Params | What it does |
|---|---|---|
| [`rrf`](../merger/rrfMerger.ts) | `k`, default 60 | Reciprocal Rank Fusion: each pipe adds `1 / (k + rank)` to an anchor's score, so anchors found by several pipes rise. A higher `k` flattens the advantage of the top ranks |
| [`exclude`](../merger/excludeMerger.ts) | `pipeKeys` | Returns what the other pipes found, minus what the named pipes found. Does not rerank |

### exclude

[exclude.ts](./exclude.ts) · removes from the previous anchors whatever the given steps find.

| Param | Default |
|---|---|
| `pipes` | required: at least one step. Each runs on its own as a drop pipe |

It is shorthand for a `merge` with the `exclude` merger, so `source` and the `exclude` merger must be registered:

```mermaid
flowchart LR
    IN["previous ids"] --> KEEP["pipe 'keep'<br/>source, without text"]
    IN --> D0["pipe 'drop0'<br/>first step"]
    IN --> D1["pipe 'drop1'<br/>second step"]
    KEEP --> X{"exclude merger<br/>keep minus drops"}
    D0 --> X
    D1 --> X
    X --> OUT["what is left,<br/>in the previous order"]
```

Each result's retrieval has `method: "merge"`.

### determined

[determinedRetrieval.ts](./determinedRetrieval.ts) · starts from anchor ids you already know. It ignores the
previous step.

| Param | Default |
|---|---|
| `list` | required, at least one anchor id, best first. Unknown ids are left out |

Useful to follow up on earlier results, for example `determined` and then `graph:neighbors`.

### source

[sourceRetrieval.ts](./sourceRetrieval.ts) · loads the previous anchors, keeping their order.

| Param | Default |
|---|---|
| `includeSource` | required. `true` also loads the text, which can be large |

Use it last, when the results need their text and no earlier step loaded it.

## Adding a step

1. Write a class that takes what it needs in its constructor, and has `getStepGenerator()`.
   [vectorRetrieval.ts](./vectorRetrieval.ts) is a short one to copy.
2. Give the generator a unique `identifier`, a `description` saying what it is good and bad at, a zod
   `availableProps` with `.describe()` on each param, and a few `samples`. An LLM chooses steps from these.
3. In `run`, return anchors **best first**, each with its `anchorId` and how it was retrieved.
4. Set `needsPrevious: true` if it only works on an earlier step's anchors, and `loadsText: true` if it can load their text:
   the guide then tells the LLM to end a pipe with it.
5. Register it: `catalog.register("StepGenerator", new MyRetrieval(repo).getStepGenerator())`.

See also [Your own step](../../README.md#your-own-step).
