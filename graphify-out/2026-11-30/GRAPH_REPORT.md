# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 89 files · ~38,052 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 613 nodes · 1708 edges · 28 communities (24 shown, 4 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 74 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7141ceee`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- seedMarkdownFolder.ts
- repository.ts
- helpers.ts
- SourceAnchorRepo
- nodejs/package.json
- crossEncoderReranker.ts
- Steps
- 2. Seeding
- TypeScript Build Config
- TypeScript Test Config
- generator.ts
- transformersEmbedder.ts
- MergerGenerator
- StepCatalog
- pipe.ts
- Merger
- package.json
- scripts
- mcp/index.ts
- BaseGenerator
- devDependencies
- BM25AnchorRepo
- schema.ts
- retrieveFromSeed.ts
- dependencies

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 39 edges
2. `registerSteps()` - 28 edges
3. `StepCatalog` - 22 edges
4. `ids()` - 22 edges
5. `zod` - 20 edges
6. `SourceAnchorRepo` - 20 edges
7. `Queryable` - 20 edges
8. `result()` - 20 edges
9. `MergerGenerator` - 19 edges
10. `seed()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `row()` --calls--> `hashSource()`  [EXTRACTED]
  nodejs/test/repo/postgres/postgresSourceAnchorRepo.test.ts → nodejs/src/repo/postgres/postgresSourceAnchorRepo.ts
- `source()` --calls--> `anchor()`  [EXTRACTED]
  nodejs/test/libraries/crossEncoder/crossEncoderReranker.test.ts → nodejs/test/helpers.ts
- `TransformersEmbedder` --implements--> `Embedder`  [EXTRACTED]
  nodejs/src/libraries/embedder/transformersEmbedder.ts → nodejs/src/contracts/embedder.ts
- `RRFMerger` --implements--> `Merger`  [EXTRACTED]
  nodejs/src/merger/rrfMerger.ts → nodejs/src/contracts/merger.ts
- `PostgresBM25AnchorRepo` --implements--> `BM25AnchorRepo`  [EXTRACTED]
  nodejs/src/repo/postgres/postgresBM25AnchorRepo.ts → nodejs/src/contracts/repository.ts

## Import Cycles
- None detected.

## Communities (28 total, 4 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.06
Nodes (45): Embedder, GraphAnchorRepo, AND, GraphAnchor, GraphVertex, MetadataAnchor, OR, RetrievedAnchorBase (+37 more)

### Community 1 - "seedMarkdownFolder.ts"
Cohesion: 0.06
Nodes (28): MetadataAnchorRepo, chunker(), RawChunkData, FileData, recursiveFileExplorer(), SourceOf, AnchorBase, BM25Map (+20 more)

### Community 2 - "repository.ts"
Cohesion: 0.07
Nodes (42): BM25Stats, VectorAnchorRepo, StepGenerator, SerializedStep, AND_OR, MetadataTuple, RetrievedMetadataAnchor, RetrievedVectorAnchor (+34 more)

### Community 3 - "helpers.ts"
Cohesion: 0.11
Nodes (34): createMcpServer(), json(), Pipe, Step, SourceRetrieval, anchor(), build(), fakeStep (+26 more)

### Community 4 - "SourceAnchorRepo"
Cohesion: 0.08
Nodes (14): ExternalSourceRepo, SourceAnchorRepo, FileExternalSourceRepo, RetrievedBaseAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, AnchorRow, fakeDb() (+6 more)

### Community 5 - "nodejs/package.json"
Cohesion: 0.15
Nodes (12): author, description, @types/node, license, main, name, type, version (+4 more)

### Community 6 - "crossEncoderReranker.ts"
Cohesion: 0.14
Nodes (13): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+5 more)

### Community 7 - "Steps"
Cohesion: 0.06
Nodes (29): Finding what to search for, How to write a pipe, Merger "exclude", Merger "rrf", Mergers, Step "bm25", Step "determined", Step "exclude" (+21 more)

### Community 8 - "2. Seeding"
Cohesion: 0.05
Nodes (37): 1.1 Seeding, 1.2 Retrieval, 1. RAG in general, 2.1 Brief example of usage, 2.2 Chunking files, 2.3 Iterating and storing anchors, 2.4 Indexers, 2.5 Running seeding on Postgres (+29 more)

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

### Community 13 - "generator.ts"
Cohesion: 0.21
Nodes (11): count(), describeType(), ExampleSets, GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+3 more)

### Community 14 - "transformersEmbedder.ts"
Cohesion: 0.21
Nodes (6): DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, @huggingface/transformers

### Community 15 - "MergerGenerator"
Cohesion: 0.20
Nodes (5): MergerGenerator, RRFMerger, RRFParams, fakeMerger(), spyMerger()

### Community 16 - "StepCatalog"
Cohesion: 0.22
Nodes (3): Sample, parseParams(), StepCatalog

### Community 17 - "pipe.ts"
Cohesion: 0.21
Nodes (10): lookupGuide, McpServerConfig, toAnswer(), exampleSteps(), pipeGuide(), PipeResult, RunPipeStep, SerializedMerger (+2 more)

### Community 18 - "Merger"
Cohesion: 0.24
Nodes (4): Merger, ExcludeMerger, ExcludeParams, sorts

### Community 19 - "package.json"
Cohesion: 0.50
Nodes (3): devDependencies, @types/node, @types/node

### Community 20 - "scripts"
Cohesion: 0.20
Nodes (10): scripts, build, dev, sample:mcp, sample:retrieve, sample:seed, start, test (+2 more)

### Community 21 - "mcp/index.ts"
Cohesion: 0.24
Nodes (6): DEFAULT_EMBEDDER_DIMENSIONS, run(), openDatabase(), @electric-sql/pglite, @electric-sql/pglite-pgvector, pg

### Community 23 - "devDependencies"
Cohesion: 0.25
Nodes (8): devDependencies, @electric-sql/pglite, @electric-sql/pglite-pgvector, @modelcontextprotocol/client, tsx, @types/node, @types/pg, typescript

### Community 25 - "schema.ts"
Cohesion: 0.48
Nodes (5): ANCHOR_SOURCE_UNIQUE, createSchema(), SCHEMA_SQL, SchemaOptions, schemaStatements()

### Community 26 - "retrieveFromSeed.ts"
Cohesion: 0.67
Nodes (4): run(), hybridSearch(), retrieve(), tokenize()

### Community 27 - "dependencies"
Cohesion: 0.40
Nodes (5): dependencies, @huggingface/transformers, @modelcontextprotocol/server, pg, zod

## Knowledge Gaps
- **158 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+153 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 197 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `repository.ts` to `helpers.ts`, `nodejs/package.json`, `generator.ts`, `MergerGenerator`, `pipe.ts`, `Merger`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `repository.ts` to `helpers.ts`, `SourceAnchorRepo`, `generator.ts`, `StepCatalog`, `pipe.ts`, `BaseGenerator`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Why does `registerSteps()` connect `repository.ts` to `anchor.ts`, `seedMarkdownFolder.ts`, `helpers.ts`, `SourceAnchorRepo`, `crossEncoderReranker.ts`, `transformersEmbedder.ts`, `MergerGenerator`, `Merger`, `mcp/index.ts`, `retrieveFromSeed.ts`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _158 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.061366181410974247 - nodes in this community are weakly interconnected._
- **Should `seedMarkdownFolder.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05593561368209256 - nodes in this community are weakly interconnected._
- **Should `repository.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06982456140350878 - nodes in this community are weakly interconnected._