# Ragall

A library for the retrieval side of RAG (Retrieval-Augmented Generation) in TypeScript. You choose how
content is indexed and compose how it is searched, in code or as plain data that an LLM can write.

## Install

```bash
npm install ragall
```

It needs Node 22.13 or later. Import from the package, or from one of its folders:

```typescript
import { Pipe, Merge, VectorRetrieval } from "ragall"
import { openSqlite, createSchema } from "ragall/repo/sqlite"
import { PostgresVectorAnchorRepo } from "ragall/repo/postgres"
```

- Every folder under `src/` with an `index.ts` can be imported this way, except `samples/`.
- From `"ragall"` itself, the repositories are in two namespaces, e.g. `sqlite.createSchema` and `postgres.createSchema`.
- `"ragall"` loads everything, including Node's SQLite, which prints an `ExperimentalWarning`. A folder loads only what it needs.
- In TypeScript, set `"skipLibCheck": true`: the types of `@huggingface/transformers` have errors of their own.

Import paths in the rest of this document are relative to `src/`. The `npm run` commands need a clone of the repository.

- [**NEW**: Let your agent drive retrieval through MCP](#new-let-your-agent-drive-retrieval-through-mcp)
- [1. RAG in general](#1-rag-in-general)
- [2. Seeding](#2-seeding)
- [3. Retrieval](#3-retrieval)
- [4. Persistence](#4-persistence)

---

## NEW: Let your agent drive retrieval through MCP

*YES, It's made for agentic RAG*

Instead of hard-coding one search strategy, let your LLM agent choose it per question. The agent writes
the pipe as JSON (`SerializedStep[]`), and the MCP server runs it and returns the anchors.

**To add it to Claude, ChatGPT or your own agent, see [CONNECT.md](CONNECT.md).** Run the server first: they connect to it.

**What the agent reads:** [PIPE_GUIDE.md](PIPE_GUIDE.md) shows every step, merger and param. It is generated
from the code with `generateProceduralContext("pipe")`, which uses each generator's `getDescription()`.
Over MCP the agent gets this text from the `pipe_guide` tool, followed by how to
[look up keywords and metadata](#looking-up-keywords-and-metadata).

```
question -> agent reads the guide -> writes SerializedStep[] -> `pipe` tool -> anchors -> agent answers
                                          ^                                      |
                                          +------- refines and calls again ------+
```

### Example

> "How do we handle refund requests over $500? Ignore the old 2023 policy."

The agent calls `pipe` with:

```json
{
  "steps": [
    { "identifier": "merge", "params": {
      "pipes": {
        "meaning": [{ "identifier": "vector", "params": {
          "query": "how do we handle refund requests over 500 dollars", "topK": 30, "basedOnPrevious": false } }],
        "keywords": [{ "identifier": "bm25", "params": {
          "keywords": ["refund", "refunds", "500"], "topK": 30, "basedOnPrevious": false } }]
      },
      "merger": { "identifier": "rrf" },
      "topK": 30
    } },
    { "identifier": "exclude", "params": { "pipes": [
      { "identifier": "metadata", "params": {
        "metadataTuples": [{ "key": "file", "value": "policies/refunds-2023.md" }], "basedOnPrevious": true } }
    ] } },
    { "identifier": "rerank", "params": {
      "query": "how do we handle refund requests over 500 dollars", "topK": 5 } }
  ]
}
```

That is: search by meaning and by keywords, fuse both rankings, drop the old file, then keep the best 5.

The answer has this shape (values are illustrative):

```json
{ "anchors": [
  { "anchorId": "9f2c...", "sourceTypeKey": "markdown", "sourceKey": "policies/refunds.md#3",
    "source": "Refunds above $500 need ...",
    "retrieval": { "method": "rerank", "query": "how do we ...", "rank": 0.93 } }
] }
```

### Looking up keywords and metadata

**Keyword search is not fuzzy for now.** `bm25` matches whole keywords exactly as stored: no stemming, no
typo tolerance, and `"Refund"` or `"refund policy"` silently match nothing. `metadata` matches keys and
values exactly too. So the agent should first look up what exists:

| MCP tool | Params | Returns | Repository method |
| --- | --- | --- | --- |
| `bm25_keywords` | `substr` (optional: all), `offset` (0) | `keywords` containing it, ignoring case, and their `total` | `getAvailableBM25Keywords` |
| `metadata_keys` | none | `keys` | `getAvailableMetadataKeys` |
| `metadata_values` | `keys` (optional: all), `offset` (0) | `metadata`: key -> values, and `totals` per key | `getAvailableMetadata` |

For example, before searching for refunds, the agent calls `bm25_keywords` with `{ "substr": "refund" }`:

```json
{ "keywords": ["refund", "refundable", "refunds"], "total": 3 }
```

and passes the ones it wants to `bm25` as `keywords`. The lookup finds parts of words only: a misspelt
`substr` such as `"refnud"` finds nothing.

The tools list at most 200 keywords, or 200 values per key; `total` and `totals` count everything, so the
agent can tell when to narrow its search. It can also ask for the next ones, with `offset`.

### Following up

If the text mentions an approval but not who gives it, the agent can search again, differently:

```json
{
  "steps": [
    { "identifier": "bm25", "params": { "keywords": ["approval", "approver"], "basedOnPrevious": false } },
    { "identifier": "metadata", "params": {
      "metadataTuples": [{ "key": "folder", "value": "policies" }], "basedOnPrevious": true } },
    { "identifier": "source", "params": { "includeSource": true } }
  ]
}
```

To search within anchors it already has, it can pass their ids as `initialAnchorIds`, or start with the
`determined` step.

### Mistakes are recoverable

An invalid pipe comes back as a tool error the agent can act on. For example, writing `topk` and leaving
out `basedOnPrevious`:

```
invalid params for "vector": basedOnPrevious: Invalid input: expected boolean, received undefined; params: Unrecognized key: "topk"
```

### What to tell your agent

The guide describes the tools, not your data. Add these to the agent's instructions:

- **Look up keywords before using `bm25`**, with `bm25_keywords`: keyword search is not fuzzy.
- What the metadata keys mean. The agent can list them and their values, but not tell that the seeding
  sample's `file` and `folder` are paths relative to the seeded folder.
- The graph steps find nothing until you build connections yourself.
- The result has text only if the last step loads it: `rerank`, or `source` with `includeSource: true`.

The server has no access control: the agent can search everything that was seeded.

---

## 1. RAG in general

An LLM only knows what it was trained on and what is in its prompt. RAG looks up the relevant pieces of
your own content first, and puts them in the prompt. It has two sides:

```
Seeding    (ahead of time)  content -> chunks -> anchors -> indexes
Retrieval  (per question)   question -> search the indexes -> rerank -> best anchors
```

Ragall returns anchors. Writing the answer from them is up to your application or its LLM.

An **anchor** is one retrievable piece of content, such as one chunk of a file. It has an id, and it points
to its source with `sourceTypeKey` and `sourceKey`. Every index refers to the anchor by that id.

### 1.1 Seeding

1. **Chunking** (optional): cut long content into pieces. Skip it if your content is already in pieces.
2. **Anchoring**: give each piece an anchor, optionally with LLM-written context added.
3. **Storing** what the anchor can be found by:
   - *embedding*: a vector of its meaning
   - *marking*: its keywords and metadata
   - *cross-referencing*: connections to other anchors, as a graph or a tree

### 1.2 Retrieval

1. **Querying**: search by embedding, marks or cross-references, alone or combined.
2. **Reranking**: compare the question with the text of a short list, and reorder it more precisely.

### Kinds of anchor index

| Index | Stores | Finds anchors by | Good at | Weak at |
| --- | --- | --- | --- | --- |
| Vector | an embedding | similar meaning | synonyms, paraphrases | exact names and codes |
| BM25 | keyword counts | words, ranked by BM25 | exact names and codes | synonyms |
| Metadata | key-value pairs | matching values | filtering | does not rank |
| Graph | one-way, tagged connections | connection tag or description, neighbours | related content | has to be built first |

---

## 2. Seeding

### 2.1 Brief example of usage

To try it on a folder of Markdown files:

```bash
npm install
npm run sample:seed -- <folder>
```

The samples use the Postgres server (with pgvector) at `DATABASE_URL`. Without it they use PGlite, a local
database in `.ragall-db` (use it from one process at a time). The embedding model is downloaded on first use.

In code:

```typescript
const sources = new PostgresSourceAnchorRepo(db, new FileExternalSourceRepo(".ragall-sources"))
const embedder = new TransformersEmbedder()

const manager = new RagInitialStoreManager(
    new AnchorStoreManager(sources),
    [
        new BM25StoreManager(new PostgresBM25AnchorRepo(db)),
        new VectorStoreManager(new PostgresVectorAnchorRepo(db, embedder), embedder),
        new MetadataStoreManager(new PostgresMetadataAnchorRepo(db),
            (_source, anchor) => ({ key: [anchor.sourceKey] })),
    ],
)

const { stored, failed } = await manager.storeAll(items) // see 2.3
```

Create the tables first with `createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS })`.

### 2.2 Chunking files

`recursiveFileExplorer` walks a folder, `chunker` cuts a file, and `fileSaver` writes chunks out if you want
to keep them as files.

```typescript
const files = recursiveFileExplorer(root, /\.md$/i, ({ filePath }) => ({
    sourceTypeKey: "markdown",
    sourceKey: relative(root, filePath).split(sep).join("/"),
}))

for await (const file of files) {
    const doc = file.getKey().sourceKey
    await fileSaver(outDir, chunker(file.getRef().filePath, 1000),
        chunk => `${doc}/chunk_${chunk.index}.md`)
}
```

`chunker(path, chunkSize)` reads the file as a stream and yields `{ index, source }`. It cuts at headings,
then between paragraphs, and inside a paragraph only when it is too long. `chunkSize` counts characters.
Chunks do not overlap.

### 2.3 Iterating and storing anchors

`storeAll` takes any iterable or async iterable of `SourceOf<T>`:

```typescript
interface SourceOf<T> {
    getKey(): SourceKey   // { sourceTypeKey, sourceKey }: stable, one per anchor
    getSource(): string   // the text
    getRef(): T           // where it came from: anything you like
}
```

For example, one item per chunk:

```typescript
async function* markdownChunks(root: string): AsyncGenerator<SourceOf<string>> {
    const files = recursiveFileExplorer(root, /\.md$/i, ({ filePath }) => ({
        sourceTypeKey: "markdown",
        sourceKey: relative(root, filePath).split(sep).join("/"),
    }))
    for await (const file of files) {
        const { sourceTypeKey, sourceKey } = file.getKey()
        const { filePath } = file.getRef()
        for await (const { index, source } of chunker(filePath, 1000)) {
            const key = { sourceTypeKey, sourceKey: `${sourceKey}#${index}` }
            yield { getKey: () => key, getSource: () => source, getRef: () => filePath }
        }
    }
}
```

For each item:

1. `AnchorStoreManager` derives the anchor id from the key, optionally enriches, and stores the anchor.
2. Every indexer then runs, in parallel, on the added context plus the original text.
3. A failure is reported in `failed` with its stage, and the other items continue.

To add LLM context to each chunk, give the anchor manager a `ContentEnricher`. The context is stored
beside the original text and never replaces it.

```typescript
const enricher = new ContentEnricher(async prompt => myLLM(prompt))
const anchors = new AnchorStoreManager<string>(sources, enricher,
    async item => readFile(item.getRef(), "utf8")) // the surrounding document
```

Seeding again with the same keys updates the same anchors. Be aware that:

- unchanged items are **not skipped**, so enrichment and embedding run again
- anchors of chunks that no longer exist are **not removed**
- graph connections are **not built** by `RagInitialStoreManager`

### 2.4 Indexers

| Indexer | Needs | Extracts |
| --- | --- | --- |
| `BM25StoreManager` | `BM25AnchorRepo`, optional `{ tokenize, stopWords }` | keyword counts |
| `VectorStoreManager` | `VectorAnchorRepo`, `Embedder` | a vector |
| `MetadataStoreManager` | `MetadataAnchorRepo`, your extract function | key-value pairs |

All are optional: pass only the ones you want.

The default `tokenize` lowercases and does not stem. **Tokenize queries the same way**, or keywords will not
match. There is no fuzzy matching: `getAvailableBM25Keywords` and `getAvailableMetadata` list
[what was stored](#looking-up-keywords-and-metadata). Use the same embedding model for seeding and searching.

For graph connections, call `GraphAnchorRepo.appendNewConnections(anchorId, vertices)` yourself, after the
anchors exist.

### 2.5 Running seeding on Postgres

You need Postgres with the [pgvector](https://github.com/pgvector/pgvector) extension available. With Docker:

```bash
docker run -d --name ragall-pg -e POSTGRES_PASSWORD=ragall -e POSTGRES_DB=ragall -p 5432:5432 pgvector/pgvector:pg17
```

The password here is for local development only.

Then, from this folder, set `DATABASE_URL` and seed. PowerShell:

```powershell
$env:DATABASE_URL = "postgres://postgres:ragall@localhost:5432/ragall"
npm run sample:seed -- C:\path\to\markdown
```

bash:

```bash
export DATABASE_URL="postgres://postgres:ragall@localhost:5432/ragall"
npm run sample:seed -- /path/to/markdown
```

- The tables and the `vector` extension are created on first run. Creating the extension needs a database user allowed to do so.
- It prints `stored N chunks, M failures`.
- The source texts are written to `.ragall-sources/`, not the database. Keep that folder: searching needs it.

Check what was stored:

```bash
docker exec -it ragall-pg psql -U postgres -d ragall -c "SELECT (SELECT count(*) FROM anchors) AS anchors, (SELECT count(*) FROM vector_anchors) AS vectors, (SELECT count(DISTINCT anchor_id) FROM bm25_anchors) AS bm25, (SELECT count(DISTINCT anchor_id) FROM metadata_anchors) AS metadata"
```

### 2.6 Customization

#### Custom chunking

Produce `SourceOf<T>` items any way you like. This one cuts on blank lines:

```typescript
function* paragraphs(name: string, text: string): Generator<SourceOf<number>> {
    const parts = text.split(/\n\s*\n/).filter(part => part.trim())
    for (const [index, part] of parts.entries()) {
        const key = { sourceTypeKey: "memo", sourceKey: `${name}#${index}` }
        yield { getKey: () => key, getSource: () => part, getRef: () => index }
    }
}

await manager.storeAll(paragraphs("notes", text))
```

#### Custom indexer

Implement `IndexStoreManager` and add it to the list:

```typescript
interface YearRepo {
    set(anchorId: string, years: number[]): Promise<void>
    remove(anchorId: string): Promise<void>
}

class YearIndexer implements IndexStoreManager {
    readonly name = "year"
    constructor(private readonly repo: YearRepo) { }

    async index(anchorId: string, source: string): Promise<void> {
        const years = (source.match(/\b(19|20)\d{2}\b/g) ?? []).map(Number)
        await this.repo.set(anchorId, [...new Set(years)])
    }

    async remove(anchorId: string): Promise<void> {
        await this.repo.remove(anchorId)
    }
}
```

To search a new index, also write a step for it (see 3.2).

---

## 3. Retrieval

### 3.1 Brief example of usage

```bash
npm run sample:retrieve -- "<question>"
```

In code, register the steps once at startup (see `samples/registerSteps.ts` for all of them), then build
and run a pipe:

```typescript
const catalog = registerSteps(db, ".ragall-sources")

const step = (identifier: string, params: Record<string, unknown>): SerializedStep =>
    ({ identifier, description: "", params })

const steps = [
    step("merge", {
        pipes: {
            meaning: [step("vector", { query, topK: 20, basedOnPrevious: false })],
            keywords: [step("bm25", { keywords: tokenize(query), topK: 20, basedOnPrevious: false })],
        },
        merger: step("rrf", {}),
        topK: 20,
    }),
    step("rerank", { query, topK: 5 }),
]

const pipe = new Pipe(...catalog.parseSteps(steps))
const { anchorIds, chronologicalRetrievalMap } = await pipe.run()
```

- `anchorIds`: the result of the last step, best first.
- `chronologicalRetrievalMap`: per anchor id, what each step returned, oldest first. The last entry is the latest.
- `pipe.describe()`: the pipe as plain data again, with defaults filled in.

### 3.2 Pipeline

Each step receives the previous step's anchor ids and returns its own, best first.

`basedOnPrevious`:
- `true` searches only within the received anchors, and returns nothing if it receives none
- `false` searches everything and **ignores** what it receives

#### Anchor retrieval steps

| Step | Params (defaults) |
| --- | --- |
| `vector` | `query`, `threshold` (0), `topK` (10), `method` ("HNSW"), `basedOnPrevious` |
| `bm25` | `keywords`, `type` ("OR"), `topK` (10), `basedOnPrevious` |
| `metadata` | `metadataTuples`, `type` ("AND"), `basedOnPrevious` |
| `graph:description` | `query`, `threshold` (0), `topK` (10), `method` ("COMPUTE"), `basedOnPrevious` |
| `graph:tag` | `tags`, `type` ("OR"), `basedOnPrevious` |
| `graph:neighbors` | none; expands the received anchors |
| `graph:transverse` | `topK` (10), `maxDepth` (10), `threshold` (0); adds what the received anchors lead to most strongly |

`threshold` is a similarity from -1 to 1, or for `graph:transverse` a connection weight.

#### Fixed anchor ids and loading text

| Step | Params | Does |
| --- | --- | --- |
| `determined` | `list` | starts from the anchor ids you give |
| `source` | `includeSource` (required) | reloads the received anchors, with their text if `true` |

Search results carry no text. End with `rerank`, or `source` with `includeSource: true`, when you need it.

#### Reranking

`rerank` takes `query`, `minRank` (-1, from -1 to 1) and `topK` (5). It loads the text of the received anchors and
reorders them. It is slow, so give it a short list.

The default reranker is a local cross-encoder. A rank is not a probability: on your content, good answers may rank far below
0, so do not set `minRank` before you have looked. Once you know the raw score to cut at, give it to the reranker, and a
`minRank` of 0 cuts there:

```typescript
new CrossEncoderReranker(undefined, undefined, { neutralScore: -8 }) // measured on the kid science lessons, not on yours
```

[The benchmark](../samples/kid_science_studies/benchmark/README.md#the-cutoff-of-the-reranker) shows how that was measured.

#### Your own step

```typescript
const firstN = new StepGenerator<{ n: number }>({
    identifier: "first",
    description: "Keeps the first n of the previous step's anchors.",
    availableProps: z.strictObject({
        n: z.number().int().positive().describe("How many to keep."),
    }),
    generatePipeStep: params => ({
        params,
        run: async previousAnchorIds => {
            const ids = previousAnchorIds.slice(0, params.n)
            const found = await sources.listWithoutSource(ids)
            // the repo may return any order, so restore the previous ranking
            const byId = new Map(found.map(anchor => [anchor.anchorId, anchor]))
            return ids.flatMap(id => byId.get(id) ?? [])
        },
    }),
})

StepCatalog.instance().register("StepGenerator", firstN)
```

The `description` and each `.describe()` are what an LLM reads, so write them for it.

#### One catalog per store

A step type like `"vector"` is the same everywhere, so a process normally needs one catalog: `StepCatalog.instance()`. But a
registered generator already holds its repositories, so it is a type **and** the store behind it. For a second store in the same
process, give that store a catalog of its own:

```typescript
const lessons = registerStepsOver(lessonRepos, { catalog: StepCatalog.create() })
const policies = registerStepsOver(policyRepos, { catalog: StepCatalog.create() })
```

If you register steps yourself, give the same catalog to `new Merge(catalog)` and `new Exclude(catalog)`: they look up the
steps inside them there.

#### Special operations: merge and exclude

##### Merge (parallel)

`merge` runs two or more named pipes on the same input and combines their rankings.

| Param | Meaning |
| --- | --- |
| `pipes` | name -> list of steps |
| `merger` | `{ identifier, params }`, default `rrf` |
| `topK` | how many to keep (10) |

| Merger | Params | Result |
| --- | --- | --- |
| `rrf` | `k` (60) | Reciprocal Rank Fusion: favours anchors ranked high in several lists |
| `exclude` | `pipeKeys` | removes what the named pipes found; does not re-rank |

To keep the previous results as one of the lists, use a pipe with a `source` step:

```json
{ "identifier": "merge", "params": {
    "pipes": {
        "previous": [{ "identifier": "source", "params": { "includeSource": false } }],
        "more": [{ "identifier": "bm25", "params": { "keywords": ["war"], "basedOnPrevious": false } }]
    },
    "merger": { "identifier": "rrf" }
} }
```

##### Exclude

Removes anchors from the previous results, keeping the order of the rest:

```json
{ "identifier": "exclude", "params": {
    "pipes": [{ "identifier": "bm25",
                "params": { "keywords": ["draft"], "topK": 1000, "basedOnPrevious": true } }]
} }
```

> **Set a high `topK` on the inner search.** It keeps its own limit (10 for `bm25`), and matches beyond that
> limit are not removed.

`exclude` needs the `source` step and the `exclude` merger to be registered.

Ragall has **no built-in access control**: a step with `basedOnPrevious: false` searches everything. Do not
expose it over data that some callers must not see.

### 3.3 The MCP interface

Through MCP (Model Context Protocol), an agent learns the building blocks, looks up what is stored, composes
a pipe and runs it.

```
pipe_guide  ->  bm25_keywords / metadata_keys / metadata_values  ->  pipe  ->  anchors
 (learn)                    (look up, when needed)                   (run)
```

#### Tools

All tools are read-only.

| Tool | Params | Returns |
| --- | --- | --- |
| `pipe_guide` | none | how to write a pipe: every step and merger with params and examples ([snapshot](PIPE_GUIDE.md)) |
| `bm25_keywords` | `substr` (optional: all), `offset` (0) | `keywords` containing it, ignoring case, and their `total` |
| `metadata_keys` | none | `keys` |
| `metadata_values` | `keys` (optional: all), `offset` (0) | `metadata`: key -> values, and `totals` per key |
| `pipe` | `steps`, `initialAnchorIds` (optional) | `anchors`, best first |

Each anchor has `anchorId`, `sourceTypeKey`, `sourceKey`, `retrieval` (how the last step found it) and
`source`, its text. End with the step that loads it: `rerank`, or `source` with `includeSource: true`.

An LLM often forgets that step. Then the server adds a `rerank` for what the pipe searched for, answers with the best 8, and
says so in a `note`. `addedRerankMinRank` sets the least rank they need. If the pipe only filtered, or there is no `rerank` step,
it adds the text of the first 8 instead. To get every anchor without its text, end with `source` and `includeSource: false`.

- An unknown step or a wrong param comes back as a tool error that says what to fix. So does a first step that needs the anchors
  of an earlier one, such as `rerank`, unless you give `initialAnchorIds`.
- The lookup tools list at most 200 keywords, or 200 values per key. The totals count everything.
- There is **no access control**: a pipe can search everything that was seeded.

#### Create the server

Register your steps first, then connect the server to a transport:

```typescript
const stepCatalog = registerSteps(db, ".ragall-sources")
const bm25AnchorRepo = new PostgresBM25AnchorRepo(db)
const metadataAnchorRepo = new PostgresMetadataAnchorRepo(db)

serveStdio(() => createMcpServer({ stepCatalog, bm25AnchorRepo, metadataAnchorRepo }))
```

`createMcpServer` also takes `instructions`: tell the agent there what your content and metadata are.

Register the `source` step: with it the server can add the text that a pipe did not load. Without it, a `note` only says that the
text is missing and how to get it.

The answer of `pipe` also tells how long each step took, in its `_meta` under `"ragall/trace"`: your client sees it, the model does
not. In code, `traced(() => pipe.run())` gives the same.

To run one server for many agents, use `serveHttp` instead of `serveStdio`: see [CONNECT.md](CONNECT.md#your-own-server).

`serveStdio` comes from `@modelcontextprotocol/server/stdio`. With stdio, stdout carries the protocol, so
log to stderr only.

#### Run the sample

It serves what you seeded:

```bash
npm run --silent sample:mcp
```

It then waits silently for a client. Keep `--silent`, so that npm writes nothing to stdout.

#### Connect a client

Build first with `npm run build`. Many clients, such as Claude Desktop, take a configuration like this
(use your own paths):

```json
{
  "mcpServers": {
    "ragall": {
      "command": "node",
      "args": [
        "C:/path/to/ragall/nodejs/dist/samples/mcp/index.js",
        "C:/path/to/ragall/nodejs/.ragall-sources"
      ],
      "env": { "DATABASE_URL": "postgres://postgres:ragall@localhost:5432/ragall" }
    }
  }
}
```

The second argument is the folder of source texts that seeding wrote. Set `DATABASE_URL` here: without it,
the local database is looked for in whatever folder the client starts the server from.

#### Test it

Use the
[MCP Inspector](https://github.com/modelcontextprotocol/inspector) (v2 needs Node 22.19 or later).
Run these from this folder.

**Web UI** (port 6274): connect, open Tools, run `pipe_guide`, then `pipe`.

```bash
npx @modelcontextprotocol/inspector -e DATABASE_URL="$DATABASE_URL" -- npx tsx src/samples/mcp/index.ts
```

**Command line:**

```bash
# list the tools
npx @modelcontextprotocol/inspector --cli --method tools/list \
  -e DATABASE_URL="$DATABASE_URL" -- npx tsx src/samples/mcp/index.ts

# list the stored keywords containing "war"
npx @modelcontextprotocol/inspector --cli --method tools/call --tool-name bm25_keywords \
  --tool-args-json '{"substr":"war"}' \
  -e DATABASE_URL="$DATABASE_URL" -- npx tsx src/samples/mcp/index.ts

# run a pipe: keyword search, then load the text
npx @modelcontextprotocol/inspector --cli --method tools/call --tool-name pipe \
  --tool-args-json '{"steps":[{"identifier":"bm25","params":{"keywords":["war"],"basedOnPrevious":false}},{"identifier":"source","params":{"includeSource":true}}]}' \
  -e DATABASE_URL="$DATABASE_URL" -- npx tsx src/samples/mcp/index.ts
```

- Pass `DATABASE_URL` with `-e`. Leave `-e` out to use the local PGlite database.
- In PowerShell, write `$env:DATABASE_URL` instead of `$DATABASE_URL`, and call `npx.cmd` so that `--` is kept. The JSON example is easier in Git Bash.
- An unknown step or a wrong param comes back as a tool error that says what to fix.

Automated tests, including the MCP server's: `npm test`.

---

## 4. Persistence

Retrieval and seeding depend only on the interfaces in `contracts/`. A Postgres + pgvector implementation is
in `repo/postgres/` ([details](src/repo/postgres/README.md)). A SQLite one, for a single file and no server, is
in `repo/sqlite/` ([details](src/repo/sqlite/README.md)). The samples in
`src/samples/` use Postgres, and the [kid science studies](../samples/kid_science_studies/README.md) sample uses SQLite.

### 4.1 Interface contracts

#### Custom repository

| Interface | Responsibility |
| --- | --- |
| `ExternalSourceRepo` | `get`, `list`, `set` the source text by type and key |
| `SourceAnchorRepo` | the base anchor, with and without its text |
| `VectorAnchorRepo` | `list` by similarity, `upsert`, `remove` |
| `BM25AnchorRepo` | `listByKeywords`, `getStats`, `getAvailableBM25Keywords`, `upsert`, `remove` |
| `MetadataAnchorRepo` | `listByKeyValues`, `getAvailableMetadataKeys`, `getAvailableMetadata`, `upsert`, `remove` |
| `GraphAnchorRepo` | search by description or tag, neighbours, add and remove connections |

Implement only what you use. Rules to follow:

- `whitelistAnchorIds`: leaving it out searches everything, an **empty list returns nothing**.
- `upsert` replaces what the index held for that anchor.
- `listByKeywords` returns **all** of an anchor's keywords: the BM25 step needs them to score. It does not rank.
- `getStats` returns `totalChunks`, `avgLength` and `docFreq` per term.
- `getAvailableBM25Keywords(substr)` returns each stored keyword containing `substr` once, ignoring case, in order. `""` returns all.
- `getAvailableMetadataKeys()` returns every key with an empty list. `getAvailableMetadata(keys?)` returns the values: of every key when `keys` is left out, and nothing for unknown keys.
- A vector `list` receives the query as text, so the repository embeds it. Return the most similar first.

A minimal in-memory `ExternalSourceRepo`:

```typescript
class MemorySourceRepo implements ExternalSourceRepo {
    private readonly texts = new Map<string, string>()
    private id = (type: string, key: string) => JSON.stringify([type, key])

    async get(type: string, key: string) {
        return this.texts.get(this.id(type, key))
    }

    async list(type: string, keys: string[]) {
        return Object.fromEntries(keys.flatMap(key => {
            const text = this.texts.get(this.id(type, key))
            return text === undefined ? [] : [[key, text]]
        }))
    }

    async set(type: string, key: string, source: string) {
        this.texts.set(this.id(type, key), source)
        return true
    }
}
```

#### Custom embedder

Implement `Embedder`: `embed(text) => Promise<number[]>`. Pass its vector size to `createSchema`.

#### Custom reranker

Implement `Reranker`. Return the anchors best first, each with `rank` from -1 to 1. This one counts words, and
[`OllamaReranker`](../samples/kid_science_studies/ollamaReranker.mts) asks a local LLM:

```typescript
class WordOverlapReranker implements Reranker {
    async rerank(query: string, items: SourceAnchor[]): Promise<RankedAnchor[]> {
        const words = new Set(tokenize(query))
        return items
            .map(item => {
                const found = new Set(tokenize(item.structure.source))
                const hits = [...words].filter(word => found.has(word)).length
                const rank = words.size ? hits / words.size : 0
                return { ...item, retrieval: { method: "rerank" as const, query, rank } }
            })
            .sort((a, b) => b.retrieval.rank - a.retrieval.rank)
    }
}

const rerankStep = new RerankRetrieval(new WordOverlapReranker(), sources).getStepGenerator()
```

Register `rerankStep` in place of the default one. If you only want another model, pass your own
`CrossEncoder` to `CrossEncoderReranker`.

---

## Development

```bash
npm run typecheck
npm test
npm run build
```

### Publishing

```bash
npm pack --dry-run   # build, and list what would be published
npm version patch    # or minor, or major
npm publish          # typecheck, test and build first
```

The package has `dist/` without the samples, this README, `PIPE_GUIDE.md` and the license. A new folder under `src/` can
be imported from the package as soon as it has an `index.ts`.
