# Ragall

A flexible RAG retrieval library: you, or your LLM agent, compose how content is searched.

**Ragall is the retrieval tool, not the agent.** Connect it to any MCP client, such as Claude, ChatGPT or your own: the agent
decides what to search for and when it has enough, and Ragall runs the search it composed. [How to connect](nodejs/CONNECT.md)

## Language support

| Language | Status |
| --- | --- |
| Node.js (TypeScript) | Available: this is what Ragall is currently made for |
| Python | Under construction |

This page explains the ideas, which do not depend on the language. For code, setup and testing, see the
[Node.js documentation](nodejs/README.md).

## Try it: a complete sample

**[Kid science studies](samples/kid_science_studies/README.md)** takes 129 short science lessons from Markdown files to
answers, with no database server:

- **Seeding** into one SQLite file, with a context for each lesson written by a local [Ollama](https://ollama.com) model
- **Retrieval** by metadata, keywords and meaning, then reranking, then following the connections between lessons
- **An MCP server** that your agent connects to, and a small agent over a local Ollama model that composes its own searches
- **A [benchmark](samples/kid_science_studies/benchmark/README.md)**: 46 questions, fixed pipelines against an agent that composes, with MRR and recall

The seeded database comes with the repository, so you can search right away, without Ollama:

```sh
cd nodejs
npm install
npm run sample:kids:mcp-demo  # search with a fixed pipe, no LLM
```

To let a local model compose the search, with [Ollama](https://ollama.com) running:

```sh
ollama pull qwen3:4b-instruct
npm run sample:kids:agent
```

## Does it work? What was measured

A small local model, `qwen3:4b-instruct`, answers from the lessons through MCP. Here is
[one run](samples/kid_science_studies/evidence/why-do-some-birds-leave-in-winter-and-its-correlation-to-ear.md), with the pipe it wrote, the
lessons it read, and the time of each step: one call, 34 seconds, of which 1.6 for retrieval. The model left out the `rerank`, so
Ragall added it.

### Can a small model write a pipe?

On 9 practice questions, how often the first pipe was valid and had every part that was asked for:

| | Whole pipeline at once | Found every expected lesson |
| --- | --- | --- |
| First instructions | 1 of 9 | 3 of 9 |
| After fixing the instructions and the error messages | **7 of 9** | **9 of 9** |

The instructions were improved on these same questions, so this shows that the teaching works, not how good the agent is on new
ones. [Details](samples/kid_science_studies/benchmark/COMPOSE.md)

### Does composing beat a fixed search?

Only slightly here, and it costs more. On 46 other questions, with the expected lessons chosen before anything was searched:

| | MRR@10 | Recall@5 | Questions without an answer refused | Seconds per question |
| --- | --- | --- | --- | --- |
| Vector search, no LLM | **0.84** | **0.93** | cannot refuse | under 0.1 |
| Agent with one fixed hybrid tool | 0.78 | 0.83 | 8 of 8 | **7** |
| Agent that composes the pipe | **0.84** | 0.87 | 8 of 8 | 24 |

- **The two agents are close.** Of the 38 questions that have an answer, their recall is the same on 34. Composing is better on 3 and worse
  on 1, which can be chance.
- **An agent helps when the question has a limit**, such as "only lessons for grades 1-3": both put the right lesson first every time.
  That comes from understanding the question, not from composing.
- **Vector search is hard to beat on 129 short lessons** about separate subjects.
- **The small model is the weak part.** Its first pipe was valid for 74% of the questions, and loaded the lessons' text itself for 52%. For
  the others Ragall adds the missing step, so part of the result is to its credit.

So: for simple questions on a small store, use a fixed search. A larger model, or a larger and less tidy store, was not tested.
[Full results](samples/kid_science_studies/benchmark/RESULTS.md), and [how it was done](samples/kid_science_studies/benchmark/README.md)

## Core concepts

**RAG** (Retrieval-Augmented Generation) looks up the relevant pieces of your own content and gives them
to an LLM as context. It has two sides:

```mermaid
flowchart LR
    subgraph Seeding["Seeding: ahead of time"]
        C["Content"] --> K["Chunking (optional)"] --> A["Anchoring"] --> I[("Indexes")]
    end
    subgraph Retrieval["Retrieval: per question"]
        Q["Question"] --> S["Search"] --> R["Rerank"] --> O["Best anchors"]
    end
    I -.-> S
```

- **Anchor:** one retrievable piece of content, such as a chunk of a file. It has an id and points to its source.
- **Seeding:** cut content into pieces, create an anchor for each, then index it in as many ways as you want.
- **Retrieval:** find anchors through those indexes, then narrow and order them.
- Ragall returns anchors. Writing the answer is the job of your LLM or application.

## Anchor building blocks

### Ways to find anchors

| Block | Finds anchors by | Good at | Watch out |
| --- | --- | --- | --- |
| `vector` | similar meaning | synonyms, paraphrases | weak on exact names and codes |
| `bm25` | keywords, ranked by BM25 | exact names and codes | not fuzzy, misses synonyms |
| `metadata` | key-value pairs | filtering | does not rank |
| `graph:description`, `graph:tag` | what an anchor's connections say | relationships | connections must be built first |
| `graph:neighbors` | following connections | related context | one-way connections |
| `graph:transverse` | following the strongest connections, however far | context further away | needs meaningful weights |
| `determined` | ids you already have | follow-up questions | |

### Ways to shape the result

| Block | Does |
| --- | --- |
| `merge` | runs several pipes on the same input and merges their results |
| `rrf` (merger) | Reciprocal Rank Fusion: favours anchors ranked high in several lists |
| `exclude` | removes several anchors (by id) from the previous results |
| `rerank` | reads the question against each anchor's text and reorders; precise but slow |
| `source` | loads the text of the anchors |

Blocks are chained into a **pipe**: each step receives the anchors of the step before it. A search can look
through everything, or only within what it received (`basedOnPrevious`).

## From fixed RAG to agent-composed retrieval

### Level 1: traditional RAG

Retrieval is hard-coded. Only a few parameters can be set, such as how many results to return. The output
goes into the LLM's context in a fixed workflow.

```mermaid
flowchart LR
    Q["Question"] --> R["Fixed retrieval<br/>(only topK etc. can change)"]
    R --> C["Context"] --> L["LLM"] --> A["Answer"]
```

Every question is searched the same way, whether it is an error code or a vague "why".

### Level 2: the agent chooses tools

The agent has several tools, some of which are RAG searches. Each returns its results to the agent, which
gathers them and decides what to call next if the information is not enough.

```mermaid
flowchart TD
    Q["Question"] --> G{"Agent decides<br/>what to call"}
    G --> V["Tool: vector search"]
    G --> K["Tool: keyword search"]
    G --> D["Tool: database or API"]
    V --> C["Agent gathers the results"]
    K --> C
    D --> C
    C --> S{"Is it sufficient?"}
    S -->|"no: get more"| G
    S -->|yes| A["Answer"]
```

More flexible, but the combining happens inside the agent: every intermediate result passes through its
context, each step is another round trip, and merging rankings is left to the LLM's judgement.

### Level 3: the agent composes the retrieval (WE ARE HERE!)

The agent is given **[procedural knowledge](nodejs/PIPE_GUIDE.md)**: which building blocks exist and how to combine them. It writes
the whole flow as JSON, and the RAG runs it as a procedure.

```mermaid
flowchart LR
    Q["Question"] --> G{"Agent"}
    P["Pipe guide<br/>(procedural knowledge)"] --> G
    G -->|"pipe as JSON"| E
    subgraph E["Ragall runs the pipe"]
        direction LR
        S1["Search"] --> M["Merge"] --> X["Expand / exclude"] --> RR["Rerank"]
    end
    E -->|"final anchors"| G
    G -->|"not enough: compose another"| E
    G --> A["Answer"]
```

Only the final anchors return to the agent. Merging and ranking are done by the library, and the agent can
still follow up with a different pipe.

## The MCP interface

Ragall offers Level 3 through MCP (Model Context Protocol), so an MCP-capable agent can use it.

| Tool | The agent uses it to |
| --- | --- |
| `pipe_guide` | learn the building blocks and how to write a pipe |
| `bm25_keywords` | find which keywords exist: those that contain a text, or all of them |
| `metadata_keys`, `metadata_values` | find which metadata exists |
| `pipe` | run the pipe it composed |

**[PIPE_GUIDE.md](nodejs/PIPE_GUIDE.md)** lists every step and merger, with their params and examples.

## Example: a composed pipe

> "How is atrial fibrillation treated in elderly patients with kidney disease? Ignore drafts."

### The flow

```mermaid
flowchart TD
    Q["1. Query"]

    subgraph PLAN["2. Agentic RAG: plan"]
        direction TB
        A1["Read pipe_guide, keep it in memory"]
        A2{"Need BM25 or metadata?"}
        A3["Get available keywords<br/>bm25_keywords"]
        A4["Get available metadata<br/>metadata_keys, metadata_values"]
        A5["Compose the flow with parameters:<br/>query, keywords, metadata"]
        subgraph SHAPE["The composed flow"]
            direction TB
            P1["vector"] --> P4["merge (RRF)"]
            P2["bm25"] --> P4
            P3["metadata → vector"] --> P4
            P4 --> P5["graph:neighbors"] --> P6["exclude"] --> P7["rerank"]
        end
        A7["Trigger the pipe tool with it"]
        A1 --> A2
        A2 -->|BM25| A3
        A2 -->|metadata| A4
        A2 -->|neither| A5
        A3 --> A5
        A4 --> A5
        A5 --> SHAPE --> A7
    end

    subgraph RAGALL["3. Ragall"]
        direction TB
        R1["Read and validate the composed flow"]

        subgraph EXEC["Execute the composed flow"]
            direction TB
            V["vector<br/>whole store, top 30"]
            B["bm25<br/>atrial, fibrillation, renal, kidney<br/>top 30"]
            M1["metadata<br/>folder = cardiology"]
            M2["vector within those<br/>anticoagulant dose, top 15"]
            F["merge with RRF, top 20"]
            N["graph:neighbors<br/>add connected anchors"]
            X["exclude<br/>folder = drafts"]
            RR["rerank against the question<br/>top 8"]
            M1 --> M2
            V --> F
            B --> F
            M2 --> F
            F --> N --> X --> RR
        end

        R2["Return anchors"]
        R1 --> EXEC --> R2
    end

    C["4. Agentic RAG receives the context"]
    S{"5. Sufficient?"}
    ANS["Answer"]

    Q --> A1
    A7 --> R1
    R2 --> C --> S
    S -->|yes| ANS
    S -->|no| AGAIN(["Back to step 2: compose another flow"])
```

### The composed flow as JSON

The agent sends this to `pipe`:

```json
{
  "steps": [
    { "identifier": "merge", "params": {
      "pipes": {
        "meaning": [
          { "identifier": "vector", "params": {
            "query": "treating atrial fibrillation in elderly patients with kidney disease",
            "topK": 30, "basedOnPrevious": false } }
        ],
        "terms": [
          { "identifier": "bm25", "params": {
            "keywords": ["atrial", "fibrillation", "renal", "kidney"],
            "topK": 30, "basedOnPrevious": false } }
        ],
        "cardiology": [
          { "identifier": "metadata", "params": {
            "metadataTuples": [{ "key": "folder", "value": "cardiology" }], "basedOnPrevious": false } },
          { "identifier": "vector", "params": {
            "query": "anticoagulant dose when kidney function is reduced",
            "topK": 15, "basedOnPrevious": true } }
        ]
      },
      "merger": { "identifier": "rrf" },
      "topK": 20
    } },
    { "identifier": "graph:neighbors", "params": {} },
    { "identifier": "exclude", "params": { "pipes": [
      { "identifier": "metadata", "params": {
        "metadataTuples": [{ "key": "folder", "value": "drafts" }], "basedOnPrevious": true } }
    ] } },
    { "identifier": "rerank", "params": {
      "query": "How is atrial fibrillation treated in elderly patients with kidney disease?",
      "topK": 8 } }
  ]
}
```

What it tries to get:

1. **Three searches at once**, each covering a different weakness:
   - `meaning`: passages about the topic, whatever words they use
   - `terms`: passages naming the exact terms
   - `cardiology`: only within that folder, a narrower question about dosing
2. **Fuse them** with RRF, so passages found by several searches rise. Keep 20.
3. **Expand** to connected passages, such as a warning linked to a treatment.
4. **Drop drafts**, including any that the expansion brought in.
5. **Rerank** against the original question. Keep the best 8.

`rerank` can also drop weak matches, with `minRank`. Measure before you use it: on the sample's lessons, the model's own "as
likely relevant as not" would drop [about two thirds of the right answers](samples/kid_science_studies/benchmark/README.md#the-cutoff-of-the-reranker).

The example assumes content with these folders and, for step 3, connections that you have built.

## Current limits

- **TODO:** Available helper functions for Seeding does not build graph connections yet. 
- **TODO:** There is no access control: a pipe can search everything that was seeded.
- **Scale:** fine for thousands of anchors. Every SQLite search, and `bm25` on Postgres too, grows with the store. `bm25` is the
  first to hurt: [measured up to 50,000 anchors](samples/kid_science_studies/benchmark/README.md#scaling-limits).

## License

[MIT](LICENSE). Contributions are welcome, under the same license.
