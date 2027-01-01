# Kid science studies

A sample for [ragall](../../README.md): 129 short science lessons for children, loaded into one SQLite file that you can
search by keywords, meaning, metadata, and the connections between lessons. No database server is needed.

The lessons cover 12 topics, from food chains to the solar system: see the [table of contents](source/README.md).

## Getting started

You need Node 22.13 or later. The database, `ragall.db`, comes with the repository, so you can search right away. From the root of the
repository:

```sh
cd nodejs
npm install
npm run sample:kids:demo
```

The first search downloads the embedding model (`Xenova/all-MiniLM-L6-v2`) and the reranker, which then run locally.

### Seeding it yourself

Only needed after you change a lesson. With [Ollama](https://ollama.com) running:

```sh
ollama pull qwen3:4b-instruct
npm run sample:kids
```

The Ollama model writes a short context for each new or changed lesson. For all 129 that is slow, and nothing is stored until the
end, so a run that is stopped starts over. At the end it prints:

```
stored 129 lessons and 526 connections in .../ragall.db, removed 0 old lessons
```

Node also prints an `ExperimentalWarning` about SQLite, which you can ignore.

## What is here

| Path            | What it is                                       |
| --------------- | ------------------------------------------------ |
| `source/`       | The lessons, one Markdown file each              |
| `lessons.mts`   | Reads the lessons from `source/`                 |
| `enrich.mts`    | Writes a context for each lesson with Ollama     |
| `migrate.mts`   | Loads the lessons into the database              |
| `retrieval.mts` | The search pipeline                              |
| `demo.mts`      | Asks questions on the command line               |
| `server.mts`    | The MCP server, for an LLM to search the lessons |
| `mcp.mts`       | Runs it over stdio                               |
| `serve.mts`     | Runs it over HTTP, for many clients              |
| `agent.mts`     | An agent over a local Ollama model               |
| `transcript.mts` | Writes a run of the agent as Markdown, with times |
| `ask.mts`       | Asks that agent a question on the command line   |
| `mcp-demo.ts`   | Sends a fixed pipe to the server, without an LLM |
| `ollama*.mts`   | The Ollama client, and a reranker that uses it   |
| `benchmark/`    | Questions, and fixed searches against the agent  |
| `ragall.db`     | Generated: the database, with the search indexes |

The database does not hold the lesson texts. It refers to the files in `source/`, and `LessonSourceRepo` in `lessons.mts`
reads them from there, without the front matter and the connected ideas. So a search needs `source/` too, and if you edit
a lesson without running the migration again, you get the new text with a warning that it has changed since it was indexed.

## How a lesson is stored

Each lesson is one anchor, not split into chunks, and is indexed in four ways:

| Index    | Made from                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------------- |
| Keywords | The words of the context and the lesson                                                               |
| Vector   | The meaning of the context and the lesson                                                             |
| Metadata | The front matter: `id`, `title`, `topic`, `level`, `tags`                                             |
| Graph    | The "Connected ideas": one-way connections, all with the tag `connected idea`, weighted by similarity |

`level` is `grades 1-3`, `grades 4-6`, or `grades 7-9`.

### The context

Before a lesson is indexed, a local Ollama model writes up to 3 sentences about it, so that more searches find it. This
context is only stored in the database, in `anchors.enriched_source`, and a search returns it as `enrichedSource`. The
files in `source/` are never changed.

To use another model, set `OLLAMA_MODEL`, for example in PowerShell:

```powershell
$env:OLLAMA_MODEL = "granite4.1:3b"; npm run sample:kids
```

Lessons that already have a context keep it, even with another model. To write all of them again, delete `ragall.db` first.

## Searching

Load the lessons first (see [Getting started](#getting-started)). Searching opens the database read-only and does not
need Ollama. The first search downloads the reranking model (`Xenova/ms-marco-MiniLM-L-6-v2`), which then runs locally.

### The demo

From `nodejs/`:

```sh
npm run sample:kids:demo
npm run sample:kids:demo -- "why is the sky blue?" --level "grades 4-6" --topic "Atmosphere" --top 5
```

Without a question, it asks three of its own. For each lesson it prints the rank, the context, the first paragraph, and
the 5 lessons it leads to most strongly. The rank goes from 1, a clear answer, to -1, unrelated. 0 is where the
[benchmark](benchmark/README.md#the-cutoff-of-the-reranker) puts the cutoff.

### The pipeline

`lessonPipe` in `retrieval.mts` builds these steps, and `LessonStore.find` runs them:

1. `metadata`: keeps only the lessons of the given level and topic. Left out when there is neither.
2. `merge`: the 20 closest lessons in meaning (`vector`) and the 20 best by keywords (`bm25`), merged into 20 with `rrf`.
3. `rerank`: compares the text of each with the question, and keeps the best 3.
4. `graph:transverse`: follows the connections of each of those 3, and adds the 5 lessons it leads to most strongly.
   These may be of any level and topic.

`find` returns the 3 lessons with their text, each with its 5 in `connected`: the title, the effective weight, how many
connections away it is, and what the connection says if it is a direct one.

The weight of a connection is how similar its two lessons are, from the vectors of their context and text. In a database
that was made before this, every weight is 1: run `npm run sample:kids` again to set them.

To use it in your own code, save a file in this folder, for example `search.mts`:

```ts
import { LessonStore } from "./retrieval.mjs"

const store = new LessonStore()
const lessons = await store.find({ question: "why do birds fly away in winter?", level: "grades 1-3" })
console.log(lessons.map(lesson => lesson.title))
store.close()
```

Run it from `nodejs/` with `npx tsx ../samples/kid_science_studies/search.mts`. The available steps are explained in
the [retrieval README](../../nodejs/src/retrieval/README.md).

### The agent

Here a local Ollama model decides how to search. It needs one that supports tools and can write nested JSON:

```sh
ollama pull qwen3:4b-instruct
npm run sample:kids:agent -- "why do some birds leave in winter, and what movement of the Earth causes winter?"
```

It prints each tool that the model calls, the pipes it writes, the lessons they find, and the answer. Nothing corrects the
model: a wrong pipe goes to the server, and the server's error goes back to it. The transcript is kept in
`evidence/`, with the time that each turn of the model, each call, and each step of a pipe took, and the text
of every lesson that the model was given, right before its answer: so you can check that the answer comes from them. For another model, set `OLLAMA_AGENT_MODEL`.

Its instructions teach it one pipeline: tags, keywords and meaning side by side in a `merge`, then a `rerank`. To check that a
model can write it, before you rely on it: `npm run sample:kids:bench:compose`.

Thinking is off, to be fast: `OLLAMA_THINK=true` turns it on.

In PowerShell, write `npm.cmd` instead of `npm` in commands that have a ` -- `: otherwise the options after it are lost.

Small models may write invalid pipes. How often, and whether composing beats a fixed pipeline, is what the
[benchmark](benchmark/README.md) measures.

### The MCP server

Its tools:

| Tool                                                | What it does                                               |
| --------------------------------------------------- | ---------------------------------------------------------- |
| `pipe`, `pipe_guide`                                | Run a pipe that the agent writes, and explain how          |
| `bm25_keywords`, `metadata_keys`, `metadata_values` | Tell what there is to search for                           |
| `search_lessons`                                    | Only with `--fixed-search`: runs the pipeline above        |

The agent composes every search itself. `search_lessons` is off by default, so that nothing
steers the agent to a fixed pipeline. It is there for the benchmark to compare with.

#### One server for every client, over HTTP

```sh
npm run sample:kids:serve
```

It serves `http://127.0.0.1:8787/mcp` until you stop it. **[How to connect Claude, ChatGPT and others](../../nodejs/CONNECT.md)**

#### One server per client, over stdio

The client starts the server itself, so there is nothing to keep running. For Claude Code:

```sh
claude mcp add kid-science -- node C:/path/to/ragall/nodejs/node_modules/tsx/dist/cli.mjs C:/path/to/ragall/samples/kid_science_studies/mcp.mts
```

For clients with a configuration file, such as Claude Desktop:

```json
{
  "mcpServers": {
    "kid-science": {
      "command": "node",
      "args": [
        "C:/path/to/ragall/nodejs/node_modules/tsx/dist/cli.mjs",
        "C:/path/to/ragall/samples/kid_science_studies/mcp.mts"
      ]
    }
  }
}
```

#### Without an LLM

To check the server alone, `npm run sample:kids:mcp-demo` sends it one fixed pipe, written as JSON in `mcp-demo.ts`. The same
database always gives the same answer:

1. `merge`: searches by tags (`metadata`), keywords (`bm25`) and meaning (`vector`) in parallel, and keeps the best 10.
2. `rerank`: keeps the 5 that best answer the query.
3. `graph:transverse`: after each of those 5, adds the 2 lessons it leads to most strongly. A lesson is listed once.
4. `source`: loads their text.

### The reranker

By default a local cross-encoder. To grade the lessons with an Ollama model instead, set `RERANKER=ollama`, and
`OLLAMA_RERANK_MODEL` for another model than `qwen3:4b-instruct`. It asks once per lesson, so it is much slower: it is there for
testing, and as an example of the `Reranker` interface.

## Adding or changing a lesson

Edit the files in `source/`, then run `npm run sample:kids` again. Changed lessons are updated, and deleted ones are
removed from the database. If any lesson cannot be read or stored, the database stays as it was.

A lesson has three parts, in this order:

```markdown
---
id: animal-birds
title: Birds
topic: Animal and Plant Kingdom
level: grades 1-3
tags: [birds, feathers, eggs, flight, beaks]
links: [animal-adaptations, plant-flowers-seeds]
---

# Birds

The lesson itself.

## Connected ideas

- [Animal Adaptations](animal-adaptations.md): beaks and feet fit the food
- [Flowers, Pollination, and Seeds](plant-flowers-seeds.md): birds spread seeds
```

- "Connected ideas" must be the last section. Each line needs a link to another lesson in `source/` and a description.
- `links` is not imported, because "Connected ideas" says the same with a description.
- `source/README.md` is not imported either, so add new lessons to it by hand.
