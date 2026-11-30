# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 86 files · ~30,185 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 532 nodes · 1594 edges · 15 communities (13 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 76 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2d6006f1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- transformersEmbedder.ts
- basedOnPrevious.test.ts
- ids
- SourceAnchorRepo
- package.json
- registerSteps.ts
- BM25 Repo and README
- TypeScript Build Config
- TypeScript Test Config
- seedMarkdownFolder.ts
- helpers.ts
- package.json

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `registerSteps()` - 26 edges
3. `ids()` - 22 edges
4. `zod` - 20 edges
5. `SourceAnchorRepo` - 20 edges
6. `StepCatalog` - 20 edges
7. `result()` - 20 edges
8. `Queryable` - 19 edges
9. `MergerGenerator` - 18 edges
10. `seed()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `fakeMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts
- `spyMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/retrieval/merge.test.ts → src/libraries/generator/generator.ts
- `connected()` --calls--> `createMcpServer()`  [EXTRACTED]
  test/libraries/mcp/mcpServer.test.ts → src/libraries/mcp/mcpServer.ts
- `row()` --calls--> `hashSource()`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts
- `setup()` --calls--> `PostgresSourceAnchorRepo`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts

## Import Cycles
- None detected.

## Communities (15 total, 2 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.06
Nodes (44): Embedder, BM25AnchorRepo, BM25Stats, GraphAnchorRepo, VectorAnchorRepo, AND, AND_OR, BM25Anchor (+36 more)

### Community 1 - "transformersEmbedder.ts"
Cohesion: 0.09
Nodes (22): DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, createMcpServer(), toAnswer() (+14 more)

### Community 2 - "basedOnPrevious.test.ts"
Cohesion: 0.11
Nodes (22): MetadataAnchorRepo, VectorSearch, BM25RetrievalParams, score(), GraphDescriptionParams, GraphRetrieval, GraphTagParams, MetadataRetrieval (+14 more)

### Community 3 - "ids"
Cohesion: 0.14
Nodes (22): hashSource(), BM25Retrieval, build(), ids(), AnchorRow, fakeDb(), fakeExternal(), result() (+14 more)

### Community 4 - "SourceAnchorRepo"
Cohesion: 0.08
Nodes (16): ExternalSourceRepo, SourceAnchorRepo, FileExternalSourceRepo, RetrievedBaseAnchor, RetrievedDeterminedAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, DeterminedRetrieval (+8 more)

### Community 5 - "package.json"
Cohesion: 0.05
Nodes (36): author, dependencies, @huggingface/transformers, @modelcontextprotocol/server, pg, zod, description, devDependencies (+28 more)

### Community 6 - "registerSteps.ts"
Cohesion: 0.10
Nodes (21): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+13 more)

### Community 7 - "BM25 Repo and README"
Cohesion: 0.15
Nodes (12): `anchors`, Behaviour worth knowing, `bm25_anchors`: one row per anchor and keyword, Changing the schema, Getting started, `graph_vertex_anchors`: one row per connection, `metadata_anchors`: one row per anchor, key and value, Postgres repositories (+4 more)

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

### Community 14 - "seedMarkdownFolder.ts"
Cohesion: 0.07
Nodes (25): chunker(), RawChunkData, FileData, recursiveFileExplorer(), SourceOf, AnchorBase, BM25Map, Metadata (+17 more)

### Community 17 - "helpers.ts"
Cohesion: 0.05
Nodes (49): Merger, BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGenerator, MergerGeneratorConfig (+41 more)

### Community 19 - "package.json"
Cohesion: 0.50
Nodes (3): devDependencies, @types/node, @types/node

## Knowledge Gaps
- **111 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+106 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 144 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `basedOnPrevious.test.ts` to `helpers.ts`, `SourceAnchorRepo`, `package.json`, `registerSteps.ts`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `helpers.ts` to `basedOnPrevious.test.ts`, `SourceAnchorRepo`, `registerSteps.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _111 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06164089347079038 - nodes in this community are weakly interconnected._
- **Should `transformersEmbedder.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09103840682788052 - nodes in this community are weakly interconnected._
- **Should `basedOnPrevious.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1076923076923077 - nodes in this community are weakly interconnected._
- **Should `ids` be split into smaller, more focused modules?**
  _Cohesion score 0.13513513513513514 - nodes in this community are weakly interconnected._