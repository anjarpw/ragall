# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 89 files · ~36,244 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 607 nodes · 1700 edges · 23 communities (20 shown, 3 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 75 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `149bb6ea`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- registerSteps.ts
- registerSteps
- anchor.ts
- testDatabase.ts
- SourceAnchorRepo
- package.json
- crossEncoderReranker.ts
- Steps
- 2. Seeding
- TypeScript Build Config
- TypeScript Test Config
- generator.ts
- indexStoreManagers.ts
- anchorStoreManager.ts
- helpers.ts
- MetadataAnchorRepo
- AnchorStoreManager
- package.json
- seedMarkdownFolder.ts
- BM25AnchorRepo
- seed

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
- `row()` --calls--> `hashSource()`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts
- `fakeStep` --calls--> `StepGenerator`  [EXTRACTED]
  test/helpers.ts → src/libraries/generator/generator.ts
- `step()` --calls--> `StepGenerator`  [EXTRACTED]
  test/libraries/generator/generator.test.ts → src/libraries/generator/generator.ts
- `numberStep()` --calls--> `StepGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts
- `fakeMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts

## Import Cycles
- None detected.

## Communities (23 total, 3 thin omitted)

### Community 0 - "registerSteps.ts"
Cohesion: 0.09
Nodes (26): GraphAnchorRepo, BM25Anchor, GraphAnchor, GraphVertex, MetadataAnchor, RetrievedGraphAnchor, ANCHOR_COLUMNS, AnchorRow (+18 more)

### Community 1 - "registerSteps"
Cohesion: 0.09
Nodes (25): ANCHOR_SOURCE_UNIQUE, createSchema(), SCHEMA_SQL, SchemaOptions, schemaStatements(), run(), openDatabase(), registerSteps() (+17 more)

### Community 2 - "anchor.ts"
Cohesion: 0.08
Nodes (36): BM25Stats, VectorAnchorRepo, StepGenerator, AND, AND_OR, MetadataTuple, OR, RetrievedAnchorBase (+28 more)

### Community 3 - "testDatabase.ts"
Cohesion: 0.15
Nodes (15): Embedder, DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, Vector (+7 more)

### Community 4 - "SourceAnchorRepo"
Cohesion: 0.09
Nodes (10): ExternalSourceRepo, SourceAnchorRepo, FileExternalSourceRepo, RetrievedBaseAnchor, RetrievedDeterminedAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, DeterminedRetrieval (+2 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (35): author, dependencies, @huggingface/transformers, @modelcontextprotocol/server, pg, zod, description, devDependencies (+27 more)

### Community 6 - "crossEncoderReranker.ts"
Cohesion: 0.13
Nodes (14): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+6 more)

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
Cohesion: 0.08
Nodes (18): Merger, BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params (+10 more)

### Community 14 - "indexStoreManagers.ts"
Cohesion: 0.16
Nodes (7): AnchorBase, BM25Map, BM25Config, BM25StoreManager, IndexStoreManager, MetadataStoreManager, VectorStoreManager

### Community 15 - "anchorStoreManager.ts"
Cohesion: 0.27
Nodes (6): FileData, SourceOf, SourceKey, StoredAnchor, StoreFailure, StoreReport

### Community 16 - "helpers.ts"
Cohesion: 0.05
Nodes (60): MergerGenerator, Sample, createMcpServer(), json(), lookupGuide, McpServerConfig, toAnswer(), exampleSteps() (+52 more)

### Community 17 - "MetadataAnchorRepo"
Cohesion: 0.24
Nodes (3): MetadataAnchorRepo, Metadata, PostgresMetadataAnchorRepo

### Community 18 - "AnchorStoreManager"
Cohesion: 0.20
Nodes (4): anchorIdOf(), AnchorStoreManager, ContentEnricher, LLM

### Community 19 - "package.json"
Cohesion: 0.50
Nodes (3): devDependencies, @types/node, @types/node

### Community 20 - "seedMarkdownFolder.ts"
Cohesion: 0.33
Nodes (5): chunker(), RawChunkData, recursiveFileExplorer(), ChunkRef, markdownChunks()

### Community 22 - "seed"
Cohesion: 0.53
Nodes (3): run(), seed(), RagInitialStoreManager

## Knowledge Gaps
- **155 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+150 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 193 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `anchor.ts` to `helpers.ts`, `generator.ts`, `SourceAnchorRepo`, `package.json`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `anchor.ts` to `helpers.ts`, `SourceAnchorRepo`, `generator.ts`?**
  _High betweenness centrality (0.035) - this node is a cross-community bridge._
- **Why does `registerSteps()` connect `registerSteps` to `registerSteps.ts`, `anchor.ts`, `testDatabase.ts`, `SourceAnchorRepo`, `crossEncoderReranker.ts`, `generator.ts`, `helpers.ts`, `MetadataAnchorRepo`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _155 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `registerSteps.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08531746031746032 - nodes in this community are weakly interconnected._
- **Should `registerSteps` be split into smaller, more focused modules?**
  _Cohesion score 0.09446693657219973 - nodes in this community are weakly interconnected._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08090117767537122 - nodes in this community are weakly interconnected._