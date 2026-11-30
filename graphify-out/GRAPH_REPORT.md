# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 89 files · ~35,418 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 597 nodes · 1676 edges · 21 communities (19 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 79 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d4dd0b66`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- transformersEmbedder.ts
- basedOnPrevious.test.ts
- ids
- PostgresSourceAnchorRepo
- package.json
- registerSteps.ts
- Steps
- 2. Seeding
- TypeScript Build Config
- TypeScript Test Config
- generator.ts
- seedMarkdownFolder.ts
- helpers.ts
- pipe.ts
- merge.test.ts
- StepGenerator
- package.json
- .getStepGenerator

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `registerSteps()` - 28 edges
3. `StepCatalog` - 22 edges
4. `ids()` - 22 edges
5. `zod` - 20 edges
6. `SourceAnchorRepo` - 20 edges
7. `Queryable` - 20 edges
8. `result()` - 20 edges
9. `MergerGenerator` - 18 edges
10. `seed()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `fakeMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts
- `fakeStep` --calls--> `StepGenerator`  [EXTRACTED]
  test/helpers.ts → src/libraries/generator/generator.ts
- `step()` --calls--> `StepGenerator`  [EXTRACTED]
  test/libraries/generator/generator.test.ts → src/libraries/generator/generator.ts
- `numberStep()` --calls--> `StepGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts
- `spyMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/retrieval/merge.test.ts → src/libraries/generator/generator.ts

## Import Cycles
- None detected.

## Communities (21 total, 2 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.07
Nodes (42): Embedder, GraphAnchorRepo, AND, AND_OR, BM25Anchor, GraphAnchor, GraphVertex, Metadata (+34 more)

### Community 1 - "transformersEmbedder.ts"
Cohesion: 0.09
Nodes (23): DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, createMcpServer(), Pipe (+15 more)

### Community 2 - "basedOnPrevious.test.ts"
Cohesion: 0.06
Nodes (37): BM25AnchorRepo, BM25Stats, VectorAnchorRepo, BM25Map, RetrievedDeterminedAnchor, VectorSearch, PostgresBM25AnchorRepo, BM25Retrieval (+29 more)

### Community 3 - "ids"
Cohesion: 0.17
Nodes (18): hashSource(), ids(), range(), AnchorRow, fakeDb(), fakeExternal(), result(), row() (+10 more)

### Community 4 - "PostgresSourceAnchorRepo"
Cohesion: 0.16
Nodes (5): ExternalSourceRepo, FileExternalSourceRepo, RetrievedBaseAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (34): author, dependencies, @huggingface/transformers, @modelcontextprotocol/server, pg, zod, description, devDependencies (+26 more)

### Community 6 - "registerSteps.ts"
Cohesion: 0.07
Nodes (31): SourceAnchorRepo, Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder (+23 more)

### Community 7 - "Steps"
Cohesion: 0.06
Nodes (28): How to write a pipe, Merger "exclude", Merger "rrf", Mergers, Step "bm25", Step "determined", Step "exclude", Step "graph:description" (+20 more)

### Community 8 - "2. Seeding"
Cohesion: 0.06
Nodes (36): 1.1 Seeding, 1.2 Retrieval, 1. RAG in general, 2.1 Brief example of usage, 2.2 Chunking files, 2.3 Iterating and storing anchors, 2.4 Indexers, 2.5 Running seeding on Postgres (+28 more)

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

### Community 13 - "generator.ts"
Cohesion: 0.15
Nodes (12): BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+4 more)

### Community 14 - "seedMarkdownFolder.ts"
Cohesion: 0.06
Nodes (25): MetadataAnchorRepo, chunker(), RawChunkData, FileData, recursiveFileExplorer(), SourceOf, AnchorBase, SourceKey (+17 more)

### Community 15 - "helpers.ts"
Cohesion: 0.18
Nodes (10): Step, TRetrieval, build(), fakeStep, serializedStep(), connected(), fakeMerger(), numberStep() (+2 more)

### Community 16 - "pipe.ts"
Cohesion: 0.22
Nodes (12): McpServerConfig, toAnswer(), exampleSteps(), pipeGuide(), PipeResult, RunPipeStep, SerializedMerger, SerializedStep (+4 more)

### Community 17 - "merge.test.ts"
Cohesion: 0.17
Nodes (8): Merger, MergerGenerator, RRFMerger, RRFParams, RetrievedFusedAnchor, params(), step(), spyMerger()

### Community 18 - "StepGenerator"
Cohesion: 0.21
Nodes (4): Sample, StepGenerator, parseParams(), StepCatalog

### Community 19 - "package.json"
Cohesion: 0.50
Nodes (3): devDependencies, @types/node, @types/node

### Community 20 - ".getStepGenerator"
Cohesion: 0.50
Nodes (3): excludeSample(), collect(), mergeSample()

## Knowledge Gaps
- **152 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+147 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 185 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `basedOnPrevious.test.ts` to `package.json`, `registerSteps.ts`, `generator.ts`, `helpers.ts`, `pipe.ts`, `merge.test.ts`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `StepGenerator` to `basedOnPrevious.test.ts`, `registerSteps.ts`, `generator.ts`, `helpers.ts`, `pipe.ts`, `merge.test.ts`, `.getStepGenerator`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Why does `registerSteps()` connect `registerSteps.ts` to `anchor.ts`, `transformersEmbedder.ts`, `basedOnPrevious.test.ts`, `PostgresSourceAnchorRepo`, `merge.test.ts`, `.getStepGenerator`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _152 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07056936647955092 - nodes in this community are weakly interconnected._
- **Should `transformersEmbedder.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08846153846153847 - nodes in this community are weakly interconnected._
- **Should `basedOnPrevious.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.061018437225636525 - nodes in this community are weakly interconnected._