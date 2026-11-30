<!-- Generated from StepCatalog.instance().generateProceduralContext("pipe"), with the steps of
     src/samples/registerSteps.ts. A snapshot: regenerate it when a step or merger changes.
     Only the step headings and one code fence were added. -->

# How to write a pipe

A pipe retrieves anchors (pieces of documents) in several steps. To run one, call:

    pipe(steps: SerializedStep[])

    type SerializedStep = {
        identifier: string               // one of the steps listed below
        params: Record<string, unknown>  // its params, as listed below; {} when it takes none
        description?: string             // ignored: leave it out
    }

For example, steps:

```text
[
  { "identifier": "<a step>", "params": { ... } },
  { "identifier": "<another step>", "params": { ... } }
]
```

- The steps run in order. Each step receives the anchors returned by the step before it, best first,
  and returns its own anchors, best first. The first step receives no anchors, unless some are given to the pipe.
- The result of the pipe is what its last step returns.
- A step with basedOnPrevious true works only within the anchors it receives, and returns nothing when it
  receives none. With basedOnPrevious false, it searches everything and ignores what it receives.
- Steps that do not take basedOnPrevious say in their description whether they need anchors from an earlier step.
- Always give "params". Inside it, give every param marked (required); the others may be left out,
  and then take their default.
- Use only the identifiers and params listed below.
- Some steps take other steps in their params, e.g. a list of pipes. Write those steps the same way, as
  SerializedStep. Each nested pipe receives the same anchors as the step that contains it.
- A merger is not a step: use it only in a step param that asks for one, as {"identifier", "params"}.
- If a pipe is invalid, the error says which step and which param is wrong. Fix that and try again.

## Steps

### Step "vector"

Semantic search: finds anchors similar in meaning to the query. Weak on exact names and codes.

Params:
- query (required): string, at least 1 character. The text to search for.
- threshold: number, from -1 to 1. Default 0. The minimum similarity.
- topK: integer, greater than 0. Default 10. The most anchors to return.
- method: string, one of "HNSW", "COMPUTE". Default "HNSW". "HNSW" is fast but approximate, "COMPUTE" is exact but slower on a large database. "HNSW" computes anyway when basedOnPrevious is true or topK is above 40.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

### Step "bm25"

Keyword search ranked by BM25. Good on exact names and codes, misses synonyms.

Params:
- keywords (required): list of strings (each at least 1 character), at least 1 item. The words to search for.
- type: string, one of "AND", "OR". Default "OR". "AND" needs all of them to match, "OR" any of them.
- topK: integer, greater than 0. Default 10. The most anchors to return.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

### Step "metadata"

Filters by metadata, without ranking by relevance. With basedOnPrevious true, keeps the previous step's order.

Params:
- metadataTuples (required): list of objects, at least 1 item. The metadata to match.
  - key (required): string, at least 1 character. The metadata key.
  - value: string. Leave it out to match any value of the key.
- type: string, one of "AND", "OR". Default "AND". "AND" needs all of them to match, "OR" any of them.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

### Step "graph:description"

Finds anchors whose outgoing connections are described by something similar in meaning to the query.

Params:
- query (required): string, at least 1 character. The text to search for.
- threshold: number, from -1 to 1. Default 0. The minimum similarity.
- topK: integer, greater than 0. Default 10. The most anchors to return.
- method: string, one of "HNSW", "COMPUTE". Default "COMPUTE". "HNSW" is fast but approximate, "COMPUTE" is exact but slower on a large database. "HNSW" computes anyway when basedOnPrevious is true or topK is above 40.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

### Step "graph:tag"

Finds anchors by the tags of their outgoing connections.

Params:
- tags (required): list of strings (each at least 1 character), at least 1 item. The tags to look for.
- type: string, one of "AND", "OR". Default "OR". "AND" needs all of them to match, "OR" any of them.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

### Step "graph:neighbors"

Expands each of the previous step's anchors to itself and the anchors it points to. Connections are one-way: if A points to B, B does not point to A unless it has its own connection. Needs an earlier step or initial anchor ids.

Params: none.

### Step "determined"

Starts from anchors you already have, given by their ids, in the order given. Ignores the previous step. Follow it with a search using basedOnPrevious true to search only through these anchors.

Params:
- list (required): list of strings (each at least 1 character), at least 1 item. The anchorIds, best first. Ids that do not exist are left out.

### Step "source"

Loads the source of the previous step's anchors, keeping their order. Does not search, so it needs an earlier step or initial anchor ids.

Params:
- includeSource (required): boolean. true will include loading the chunk, which is quite huge,.

### Step "rerank"

Re-orders the previous step's anchors by how relevant their source is to the query. More precise than search but slow, so use it on a short list. Does not find new anchors.

Params:
- query (required): string, at least 1 character. The text to rank against.
- minRank: number, from -1 to 1. Default -1. Anchors ranked lower are dropped.
- topK: integer, greater than 0. Default 5. The most anchors to return.

### Step "merge"

Runs several pipes on the same input and merges their rankings into one. Use it to combine searches that are good at different things, e.g. vector and bm25.

Params:
- pipes (required): object, each value: list of objects, at least 1 item. Two or more pipes, each a name you choose mapped to its list of steps. Every pipe is given the previous step's anchors.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.
- merger (required): object. The merging method, one of the available mergers.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.
- topK: integer, greater than 0. Default 10. The most anchors to return.

### Step "exclude"

Removes anchors from the previous step's results, keeping the order of the rest. Needs an earlier step or initial anchor ids.

Params:
- pipes (required): list of objects, at least 1 item. The steps that find what to remove. Each one runs on its own, given the previous step's anchors, and every anchor any of them finds is removed.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.

## Mergers

### Merger "rrf"

Reciprocal Rank Fusion: favors anchors ranked high in several lists.

Params:
- k: number, greater than 0. Default 60. A higher k flattens the advantage of top ranks.

### Merger "exclude"

Removes the anchors found by some pipes from the results of the others. Does not re-rank: the other pipes are listed one after another.

Params:
- pipeKeys (required): list of strings (each at least 1 character), at least 1 item. The names of the pipes whose anchors are removed.
