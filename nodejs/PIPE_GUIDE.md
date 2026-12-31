<!-- The text of the MCP "pipe_guide" tool, with the steps of src/samples/registerSteps.ts.
     A snapshot: regenerate it when a step, a merger or a sample changes.
     Only formatting was added: step headings, code fences and line breaks inside the examples. -->

# How to write a pipe

A pipe retrieves anchors (pieces of documents) in several steps. To run one, call:

    pipe(steps: SerializedStep[])

    type SerializedStep = {
        identifier: string               // one of the steps listed below
        params: Record<string, unknown>  // its params, as listed below; {} when it takes none
        description?: string             // ignored: leave it out
    }

For example:

```js
pipe([
  {"identifier":"vector","params":{"query":"how is an irregular heart rhythm treated","topK":10,"basedOnPrevious":false}},
  {"identifier":"rerank","params":{"query":"how is an irregular heart rhythm treated","topK":5}}
])
```

- The steps run in order. Each step receives the anchors returned by the step before it, best first,
  and returns its own anchors, best first. The first step receives no anchors, unless some are given to the pipe.
- The result of the pipe is what its last step returns.
- ALWAYS end the pipe with "rerank" or "source": only these load the text. A search, or a merge of searches, only tells which
  anchors match. Without their text you cannot answer from them. It goes after the other steps, not inside a nested pipe.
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

Examples:

```js
// Search everything by meaning.
pipe([
  ...,
  {
    "identifier": "vector",
    "params": {
      "query": "how is an irregular heart rhythm treated",
      "topK": 10,
      "basedOnPrevious": false
    }
  },
  ...
])

// Search within the previous results, exactly.
pipe([
  ...,
  {
    "identifier": "vector",
    "params": {
      "query": "side effects of blood thinners",
      "topK": 5,
      "method": "COMPUTE",
      "basedOnPrevious": true
    }
  },
  ...
])
```

### Step "bm25"

Keyword search ranked by BM25. Good on exact names and codes, misses synonyms.

Params:
- keywords (required): list of strings (each at least 1 character), at least 1 item. The words to search for.
- type: string, one of "AND", "OR". Default "OR". "AND" needs all of them to match, "OR" any of them.
- topK: integer, greater than 0. Default 10. The most anchors to return.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

Examples:

```js
// Search everything for any of two keywords.
pipe([
  ...,
  {
    "identifier": "bm25",
    "params": {
      "keywords": [
        "atrial",
        "fibrillation"
      ],
      "type": "OR",
      "basedOnPrevious": false
    }
  },
  ...
])

// Search within the previous results, needing both keywords.
pipe([
  ...,
  {
    "identifier": "bm25",
    "params": {
      "keywords": [
        "warfarin",
        "dosage"
      ],
      "type": "AND",
      "topK": 5,
      "basedOnPrevious": true
    }
  },
  ...
])
```

### Step "metadata"

Filters by metadata, without ranking by relevance. With basedOnPrevious true, keeps the previous step's order.

Params:
- metadataTuples (required): list of objects, at least 1 item. The metadata to match.
  - key (required): string, at least 1 character. The metadata key.
  - value: string. Leave it out to match any value of the key.
- type: string, one of "AND", "OR". Default "AND". "AND" needs all of them to match, "OR" any of them.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

Examples:

```js
// Find everything in one folder.
pipe([
  ...,
  {
    "identifier": "metadata",
    "params": {
      "metadataTuples": [
        {
          "key": "folder",
          "value": "cardiology"
        }
      ],
      "basedOnPrevious": false
    }
  },
  ...
])

// Keep the previous results that have an author, whoever it is.
pipe([
  ...,
  {
    "identifier": "metadata",
    "params": {
      "metadataTuples": [
        {
          "key": "author"
        }
      ],
      "basedOnPrevious": true
    }
  },
  ...
])
```

### Step "rerank"

Re-orders the previous step's anchors by how relevant their source is to the query. More precise than search but slow, so use it on a short list. Does not find new anchors. Loads their text, so it is the usual last step of a pipe: after the searches, or after the "merge" of them.

Params:
- query (required): string, at least 1 character. The text to rank against.
- minRank: number, from -1 to 1. Default -1. Anchors ranked lower are dropped. Good answers can rank below 0, so leave it out unless you know which ranks they get.
- topK: integer, greater than 0. Default 5. The most anchors to return.

Examples:

```js
// Keep the 5 that best answer the question.
pipe([
  ...,
  {"identifier": "rerank", "params": {"query": "how is an irregular heart rhythm treated", "topK": 5}},
  ...
])

// Keep up to 10, for a question that needs several.
pipe([
  ...,
  {"identifier": "rerank", "params": {"query": "side effects of blood thinners", "topK": 10}},
  ...
])
```

### Step "graph:description"

Finds anchors whose outgoing connections are described by something similar in meaning to the query.

Params:
- query (required): string, at least 1 character. The text to search for.
- threshold: number, from -1 to 1. Default 0. The minimum similarity.
- topK: integer, greater than 0. Default 10. The most anchors to return.
- method: string, one of "HNSW", "COMPUTE". Default "COMPUTE". "HNSW" is fast but approximate, "COMPUTE" is exact but slower on a large database. "HNSW" computes anyway when basedOnPrevious is true or topK is above 40.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

Examples:

```js
// Search the relations by meaning.
pipe([
  ...,
  {
    "identifier": "graph:description",
    "params": {
      "query": "is the cause of",
      "topK": 10,
      "basedOnPrevious": false
    }
  },
  ...
])

// Search within the previous results, with a minimum similarity.
pipe([
  ...,
  {
    "identifier": "graph:description",
    "params": {
      "query": "is treated with",
      "threshold": 0.5,
      "topK": 5,
      "basedOnPrevious": true
    }
  },
  ...
])
```

### Step "graph:tag"

Finds anchors by the tags of their outgoing connections.

Params:
- tags (required): list of strings (each at least 1 character), at least 1 item. The tags to look for.
- type: string, one of "AND", "OR". Default "OR". "AND" needs all of them to match, "OR" any of them.
- basedOnPrevious (required): boolean. true searches only within the previous step's anchors (and finds nothing when there are none); false searches everything.

Examples:

```js
// Find the relations with a tag.
pipe([
  ...,
  {"identifier": "graph:tag", "params": {"tags": ["causes"], "type": "OR", "basedOnPrevious": false}},
  ...
])

// Keep the previous results that have either tag.
pipe([
  ...,
  {
    "identifier": "graph:tag",
    "params": {
      "tags": [
        "causes",
        "treats"
      ],
      "type": "OR",
      "basedOnPrevious": true
    }
  },
  ...
])
```

### Step "graph:neighbors"

Expands each of the previous step's anchors to itself and the anchors it points to. Connections are one-way: if A points to B, B does not point to A unless it has its own connection. Needs an earlier step or initial anchor ids.

Params: none.

Examples:

```js
// No params are needed.
pipe([
  ...,
  {"identifier": "graph:neighbors", "params": {}},
  ...
])

// Expand what an earlier step found; there is nothing to set.
pipe([
  ...,
  {"identifier": "graph:neighbors", "params": {}},
  ...
])
```

### Step "graph:transverse"

Expands each of the previous step's anchors to itself and the anchors it leads to most strongly, directly or over several connections. Best first by effective weight: the weights of the connections on the way, multiplied. Connections are one-way. For the direct neighbors only, whatever their weight, use "graph:neighbors". Needs an earlier step or initial anchor ids.

Params:
- topK: integer, greater than 0. Default 10. The most anchors to add for each previous anchor.
- maxDepth: integer, from 1 to 10. Default 10. The most connections in a row. 1 takes direct neighbors only.
- threshold: number, from 0 to 1. Default 0. Only connections with a weight above this are followed.

Examples:

```js
// Add the 5 most strongly connected anchors, however far.
pipe([
  ...,
  {"identifier": "graph:transverse", "params": {"topK": 5}},
  ...
])

// Stay close, and ignore weak connections.
pipe([
  ...,
  {"identifier": "graph:transverse", "params": {"topK": 10, "maxDepth": 2, "threshold": 0.5}},
  ...
])
```

### Step "determined"

Starts from anchors you already have, given by their ids, in the order given. Ignores the previous step. Follow it with a search using basedOnPrevious true to search only through these anchors.

Params:
- list (required): list of strings (each at least 1 character), at least 1 item. The anchorIds, best first. Ids that do not exist are left out.

Examples:

```js
// Start from a known anchor.
pipe([
  ...,
  {"identifier": "determined", "params": {"list": ["<an anchorId>"]}},
  ...
])

// Start from several anchors, best first.
pipe([
  ...,
  {"identifier": "determined", "params": {"list": ["<the best anchorId>", "<the next anchorId>"]}},
  ...
])
```

### Step "source"

Loads the source of the previous step's anchors, keeping their order. Does not search, so it needs an earlier step or initial anchor ids. Use it last, with includeSource true, when the pipe does not end with a step that ranks by the text.

Params:
- includeSource (required): boolean. true also loads the text, which can be long; false gives the anchors without it.

Examples:

```js
// Pass on the previous results with their source text.
pipe([
  ...,
  {"identifier": "source", "params": {"includeSource": true}},
  ...
])

// Pass on the previous results without their source text.
pipe([
  ...,
  {"identifier": "source", "params": {"includeSource": false}},
  ...
])
```

### Step "merge"

Runs several pipes on the same input and merges their rankings into one. Use it to combine searches that are good at different things, e.g. vector and bm25.

Params:
- pipes (required): object, each value: list of objects, at least 1 item. Two or more pipes, each a name you choose mapped to its list of steps. Every pipe is given the previous step's anchors.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.
- merger: object. Default {"identifier":"rrf"}. The merging method, one of the available mergers.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.
- topK: integer, greater than 0. Default 10. The most anchors to return.

Examples:

```js
// Merge the rankings of two searches.
pipe([
  ...,
  {
    "identifier": "merge",
    "params": {
      "pipes": {
        "first": [
          {
            "identifier": "vector",
            "params": {
              "query": "how is an irregular heart rhythm treated",
              "topK": 10,
              "basedOnPrevious": false
            }
          }
        ],
        "second": [
          {
            "identifier": "bm25",
            "params": {
              "keywords": [
                "atrial",
                "fibrillation"
              ],
              "type": "OR",
              "basedOnPrevious": false
            }
          }
        ]
      },
      "merger": {
        "identifier": "rrf",
        "params": {
          "k": 60
        }
      },
      "topK": 10
    }
  },
  ...
])

// A pipe can have several steps.
pipe([
  ...,
  {
    "identifier": "merge",
    "params": {
      "pipes": {
        "first": [
          {
            "identifier": "vector",
            "params": {
              "query": "how is an irregular heart rhythm treated",
              "topK": 10,
              "basedOnPrevious": false
            }
          },
          {
            "identifier": "rerank",
            "params": {
              "query": "how is an irregular heart rhythm treated",
              "topK": 5
            }
          }
        ],
        "second": [
          {
            "identifier": "bm25",
            "params": {
              "keywords": [
                "atrial",
                "fibrillation"
              ],
              "type": "OR",
              "basedOnPrevious": false
            }
          }
        ]
      },
      "merger": {
        "identifier": "rrf",
        "params": {
          "k": 60
        }
      },
      "topK": 5
    }
  },
  ...
])
```

### Step "exclude"

Removes anchors from the previous step's results, keeping the order of the rest. Needs an earlier step or initial anchor ids.

Params:
- pipes (required): list of objects, at least 1 item. The steps that find what to remove. Each one runs on its own, given the previous step's anchors, and every anchor any of them finds is removed.
  - identifier (required): string. Which step or merger.
  - description: string. Default "". Ignored when read.
  - params: object. Default {}. Its params.

Examples:

```js
// Remove what a search finds.
pipe([
  ...,
  {
    "identifier": "exclude",
    "params": {
      "pipes": [
        {
          "identifier": "vector",
          "params": {
            "query": "how is an irregular heart rhythm treated",
            "topK": 10,
            "basedOnPrevious": false
          }
        }
      ]
    }
  },
  ...
])

// Remove what either of two searches finds.
pipe([
  ...,
  {
    "identifier": "exclude",
    "params": {
      "pipes": [
        {
          "identifier": "vector",
          "params": {
            "query": "how is an irregular heart rhythm treated",
            "topK": 10,
            "basedOnPrevious": false
          }
        },
        {
          "identifier": "bm25",
          "params": {
            "keywords": [
              "atrial",
              "fibrillation"
            ],
            "type": "OR",
            "basedOnPrevious": false
          }
        }
      ]
    }
  },
  ...
])
```

## Mergers

### Merger "rrf"

Reciprocal Rank Fusion: favors anchors ranked high in several lists.

Params:
- k: number, greater than 0. Default 60. A higher k flattens the advantage of top ranks.

Examples:

```js
// The usual constant.
merger = {"identifier": "rrf", "params": {"k": 60}}

// Give the top ranks more weight.
merger = {"identifier": "rrf", "params": {"k": 10}}
```

### Merger "exclude"

Removes the anchors found by some pipes from the results of the others. Does not re-rank: the other pipes are listed one after another.

Params:
- pipeKeys (required): list of strings (each at least 1 character), at least 1 item. The names of the pipes whose anchors are removed.

Examples:

```js
// Remove what the pipe named second found.
merger = {"identifier": "exclude", "params": {"pipeKeys": ["second"]}}

// Remove what two pipes found.
merger = {"identifier": "exclude", "params": {"pipeKeys": ["second", "third"]}}
```

## Finding what to search for

Keywords and metadata match only exactly as stored. One that is not stored finds nothing and does no harm in a "merge", so you
can guess them there. To be sure, look them up:
- bm25_keywords(substr, offset): the stored keywords containing a text, or all without one, for the "bm25" step.
- metadata_keys(): the metadata keys, then metadata_values(keys): their values, for the "metadata" step.
