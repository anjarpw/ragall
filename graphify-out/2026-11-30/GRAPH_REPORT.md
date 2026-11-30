# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 82 files · ~29,316 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 516 nodes · 1512 edges · 20 communities (18 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 74 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2d6006f1`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- transformersEmbedder.ts
- bm25Retrieval.ts
- helpers.ts
- PostgresSourceAnchorRepo
- package.json
- retrieveFromSeed.ts
- BM25 Repo and README
- merge.test.ts
- TypeScript Build Config
- TypeScript Test Config
- generator.ts
- seedMarkdownFolder.ts
- pipe.ts
- StepCatalog
- Merger
- StepGenerator
- package.json

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `retrieve()` - 22 edges
3. `ids()` - 22 edges
4. `SourceAnchorRepo` - 20 edges
5. `zod` - 19 edges
6. `StepCatalog` - 19 edges
7. `result()` - 19 edges
8. `MergerGenerator` - 18 edges
9. `Queryable` - 18 edges
10. `seed()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `fakeMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts
- `spyMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/retrieval/merge.test.ts → src/libraries/generator/generator.ts
- `row()` --calls--> `hashSource()`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts
- `fakeStep` --calls--> `StepGenerator`  [EXTRACTED]
  test/helpers.ts → src/libraries/generator/generator.ts
- `numberStep()` --calls--> `StepGenerator`  [EXTRACTED]
  test/libraries/pipe/pipe.test.ts → src/libraries/generator/generator.ts

## Import Cycles
- None detected.

## Communities (20 total, 2 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.07
Nodes (42): Embedder, BM25Stats, GraphAnchorRepo, AND, AND_OR, BM25Anchor, GraphAnchor, GraphVertex (+34 more)

### Community 1 - "transformersEmbedder.ts"
Cohesion: 0.19
Nodes (7): DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, @huggingface/transformers

### Community 2 - "bm25Retrieval.ts"
Cohesion: 0.12
Nodes (13): BM25AnchorRepo, VectorSearch, BM25Retrieval, BM25RetrievalParams, score(), GraphDescriptionParams, GraphTagParams, MetadataRetrievalParams (+5 more)

### Community 3 - "helpers.ts"
Cohesion: 0.11
Nodes (33): TRetrieval, hashSource(), DeterminedRetrieval, GraphRetrieval, MetadataRetrieval, VectorRetrieval, anchor(), build() (+25 more)

### Community 4 - "PostgresSourceAnchorRepo"
Cohesion: 0.09
Nodes (18): ExternalSourceRepo, FileExternalSourceRepo, RetrievedBaseAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, ANCHOR_SOURCE_UNIQUE, createSchema(), SCHEMA_SQL (+10 more)

### Community 5 - "package.json"
Cohesion: 0.05
Nodes (35): author, dependencies, @huggingface/transformers, pg, zod, description, devDependencies, @electric-sql/pglite (+27 more)

### Community 6 - "retrieveFromSeed.ts"
Cohesion: 0.09
Nodes (20): SourceAnchorRepo, Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder (+12 more)

### Community 7 - "BM25 Repo and README"
Cohesion: 0.15
Nodes (12): `anchors`, Behaviour worth knowing, `bm25_anchors`: one row per anchor and keyword, Changing the schema, Getting started, `graph_vertex_anchors`: one row per connection, `metadata_anchors`: one row per anchor, key and value, Postgres repositories (+4 more)

### Community 8 - "merge.test.ts"
Cohesion: 0.20
Nodes (12): Pipe, RetrievedFusedAnchor, Exclude, SourceRetrieval, SourceRetrievalParams, fakeStep, resetCatalog(), serializedStep() (+4 more)

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

### Community 13 - "generator.ts"
Cohesion: 0.18
Nodes (11): BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+3 more)

### Community 14 - "seedMarkdownFolder.ts"
Cohesion: 0.06
Nodes (29): MetadataAnchorRepo, VectorAnchorRepo, chunker(), RawChunkData, FileData, recursiveFileExplorer(), SourceOf, AnchorBase (+21 more)

### Community 15 - "pipe.ts"
Cohesion: 0.21
Nodes (11): PipeResult, RunPipeStep, SerializedMerger, SerializedStep, AnyRetrievedAnchor, ExcludeStepParams, collect(), Merge (+3 more)

### Community 16 - "StepCatalog"
Cohesion: 0.22
Nodes (4): MergerGenerator, parseParams(), pipeGuide(), StepCatalog

### Community 17 - "Merger"
Cohesion: 0.14
Nodes (6): Merger, ExcludeMerger, ExcludeParams, RRFMerger, RRFParams, sorts

### Community 18 - "StepGenerator"
Cohesion: 0.19
Nodes (5): StepGenerator, Step, RetrievedDeterminedAnchor, DeterminedRetrievalParams, step()

### Community 19 - "package.json"
Cohesion: 0.50
Nodes (3): devDependencies, @types/node, @types/node

## Knowledge Gaps
- **108 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+103 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 140 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `pipe.ts` to `bm25Retrieval.ts`, `helpers.ts`, `package.json`, `retrieveFromSeed.ts`, `merge.test.ts`, `generator.ts`, `Merger`, `StepGenerator`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `StepGenerator` to `bm25Retrieval.ts`, `helpers.ts`, `retrieveFromSeed.ts`, `merge.test.ts`, `generator.ts`, `pipe.ts`, `StepCatalog`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Why does `SourceAnchorRepo` connect `retrieveFromSeed.ts` to `anchor.ts`, `helpers.ts`, `PostgresSourceAnchorRepo`, `merge.test.ts`, `seedMarkdownFolder.ts`, `StepGenerator`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _108 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07222982216142271 - nodes in this community are weakly interconnected._
- **Should `bm25Retrieval.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12433862433862433 - nodes in this community are weakly interconnected._
- **Should `helpers.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11180992313067785 - nodes in this community are weakly interconnected._