# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 75 files · ~28,067 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 488 nodes · 1369 edges · 20 communities (17 shown, 3 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 72 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `799fd919`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- generator.ts
- repository.ts
- helpers.ts
- SourceAnchorRepo
- package.json
- crossEncoderReranker.ts
- BM25 Repo and README
- AnchorBase
- TypeScript Build Config
- TypeScript Test Config
- exclude.test.ts
- anchorStoreManager.ts
- chunker.ts
- params
- pipe.ts
- Merger
- MergerGenerator

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `ids()` - 22 edges
3. `SourceAnchorRepo` - 20 edges
4. `zod` - 19 edges
5. `result()` - 19 edges
6. `MergerGenerator` - 18 edges
7. `StepCatalog` - 18 edges
8. `toAnchorBase()` - 17 edges
9. `Queryable` - 17 edges
10. `anchor()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `spyMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/retrieval/merge.test.ts → src/libraries/generator/generator.ts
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

## Communities (20 total, 3 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.07
Nodes (37): AND, BM25Anchor, GraphAnchor, GraphVertex, MetadataAnchor, OR, RetrievedAnchorBase, RetrievedBM25Anchor (+29 more)

### Community 1 - "generator.ts"
Cohesion: 0.16
Nodes (12): BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+4 more)

### Community 2 - "repository.ts"
Cohesion: 0.08
Nodes (34): BM25AnchorRepo, BM25Stats, GraphAnchorRepo, MetadataAnchorRepo, VectorAnchorRepo, StepGenerator, AND_OR, BM25Map (+26 more)

### Community 3 - "helpers.ts"
Cohesion: 0.08
Nodes (37): Embedder, DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, Vector (+29 more)

### Community 4 - "SourceAnchorRepo"
Cohesion: 0.10
Nodes (15): ExternalSourceRepo, SourceAnchorRepo, RetrievedBaseAnchor, RetrievedDeterminedAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, DeterminedRetrieval, DeterminedRetrievalParams (+7 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (31): author, dependencies, @huggingface/transformers, pg, zod, description, devDependencies, @electric-sql/pglite (+23 more)

### Community 6 - "crossEncoderReranker.ts"
Cohesion: 0.14
Nodes (13): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+5 more)

### Community 7 - "BM25 Repo and README"
Cohesion: 0.15
Nodes (12): `anchors`, Behaviour worth knowing, `bm25_anchors`: one row per anchor and keyword, Changing the schema, Getting started, `graph_vertex_anchors`: one row per connection, `metadata_anchors`: one row per anchor, key and value, Postgres repositories (+4 more)

### Community 8 - "AnchorBase"
Cohesion: 0.10
Nodes (7): AnchorBase, Metadata, BM25StoreManager, IndexStoreManager, MetadataStoreManager, tokenize(), VectorStoreManager

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

### Community 13 - "exclude.test.ts"
Cohesion: 0.20
Nodes (10): Pipe, Exclude, collect(), anchor(), fakeStep, resetCatalog(), serializedStep(), source() (+2 more)

### Community 14 - "anchorStoreManager.ts"
Cohesion: 0.12
Nodes (12): FileData, recursiveFileExplorer(), SourceOf, SourceKey, anchorIdOf(), AnchorStoreManager, StoredAnchor, ContentEnricher (+4 more)

### Community 16 - "params"
Cohesion: 0.24
Nodes (4): RRFMerger, RRFParams, params(), step()

### Community 17 - "pipe.ts"
Cohesion: 0.23
Nodes (12): PipeResult, RunPipeStep, SerializedMerger, SerializedStep, AnyRetrievedAnchor, RetrievedFusedAnchor, ExcludeStepParams, Merge (+4 more)

### Community 18 - "Merger"
Cohesion: 0.21
Nodes (4): Merger, ExcludeMerger, ExcludeParams, sorts

### Community 19 - "MergerGenerator"
Cohesion: 0.20
Nodes (5): MergerGenerator, parseParams(), pipeGuide(), StepCatalog, fakeMerger()

## Knowledge Gaps
- **103 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+98 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 133 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `pipe.ts` to `generator.ts`, `repository.ts`, `helpers.ts`, `SourceAnchorRepo`, `package.json`, `exclude.test.ts`, `params`, `Merger`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `repository.ts` to `generator.ts`, `helpers.ts`, `SourceAnchorRepo`, `exclude.test.ts`, `params`, `pipe.ts`, `MergerGenerator`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Why does `SourceAnchorRepo` connect `SourceAnchorRepo` to `anchor.ts`, `repository.ts`, `helpers.ts`, `exclude.test.ts`, `anchorStoreManager.ts`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Are the 17 inferred relationships involving `result()` (e.g. with `crossEncoderReranker.test.ts` and `embedder/model.test.ts`) actually correct?**
  _`result()` has 17 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _103 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07387387387387387 - nodes in this community are weakly interconnected._
- **Should `repository.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07936507936507936 - nodes in this community are weakly interconnected._