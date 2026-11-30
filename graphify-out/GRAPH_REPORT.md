# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 77 files · ~28,842 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 504 nodes · 1440 edges · 14 communities (12 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 73 edges (avg confidence: 0.82)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `799fd919`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- anchor.ts
- transformersEmbedder.ts
- StepGenerator
- helpers.ts
- postgresSourceAnchorRepo.test.ts
- package.json
- crossEncoderReranker.ts
- BM25 Repo and README
- TypeScript Build Config
- TypeScript Test Config
- seedMarkdownFolder.ts
- pipe.ts

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `ids()` - 22 edges
3. `SourceAnchorRepo` - 20 edges
4. `zod` - 19 edges
5. `result()` - 19 edges
6. `MergerGenerator` - 18 edges
7. `StepCatalog` - 18 edges
8. `Queryable` - 18 edges
9. `toAnchorBase()` - 17 edges
10. `seed()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `seed()` --calls--> `TransformersEmbedder`  [EXTRACTED]
  samples/seedMarkdownFolder.ts → src/libraries/embedder/transformersEmbedder.ts
- `seed()` --calls--> `PostgresBM25AnchorRepo`  [EXTRACTED]
  samples/seedMarkdownFolder.ts → src/repo/postgres/postgresBM25AnchorRepo.ts
- `seed()` --calls--> `PostgresMetadataAnchorRepo`  [EXTRACTED]
  samples/seedMarkdownFolder.ts → src/repo/postgres/postgresMetadataAnchorRepo.ts
- `seed()` --calls--> `PostgresSourceAnchorRepo`  [EXTRACTED]
  samples/seedMarkdownFolder.ts → src/repo/postgres/postgresSourceAnchorRepo.ts
- `seed()` --calls--> `PostgresVectorAnchorRepo`  [EXTRACTED]
  samples/seedMarkdownFolder.ts → src/repo/postgres/postgresVectorAnchorRepo.ts

## Import Cycles
- None detected.

## Communities (14 total, 2 thin omitted)

### Community 0 - "anchor.ts"
Cohesion: 0.07
Nodes (42): BM25Stats, GraphAnchorRepo, MetadataAnchorRepo, AND, AND_OR, BM25Anchor, GraphAnchor, GraphVertex (+34 more)

### Community 1 - "transformersEmbedder.ts"
Cohesion: 0.19
Nodes (7): DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, @huggingface/transformers

### Community 2 - "StepGenerator"
Cohesion: 0.07
Nodes (31): BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+23 more)

### Community 3 - "helpers.ts"
Cohesion: 0.10
Nodes (36): Embedder, VectorAnchorRepo, TRetrieval, Vector, BM25Retrieval, DeterminedRetrieval, MetadataRetrieval, RerankRetrieval (+28 more)

### Community 4 - "postgresSourceAnchorRepo.test.ts"
Cohesion: 0.09
Nodes (18): FileExternalSourceRepo, ExternalSourceRepo, RetrievedBaseAnchor, RetrievedSourceAnchor, hashSource(), PostgresSourceAnchorRepo, ANCHOR_SOURCE_UNIQUE, createSchema() (+10 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (34): author, dependencies, @huggingface/transformers, pg, zod, description, devDependencies, @electric-sql/pglite (+26 more)

### Community 6 - "crossEncoderReranker.ts"
Cohesion: 0.13
Nodes (14): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+6 more)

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
Cohesion: 0.05
Nodes (29): ChunkRef, [folder, sourceStoreDir = ".ragall-sources"], markdownChunks(), seed(), BM25AnchorRepo, SourceAnchorRepo, chunker(), RawChunkData (+21 more)

### Community 17 - "pipe.ts"
Cohesion: 0.06
Nodes (31): Merger, MergerGenerator, parseParams(), Pipe, pipeGuide(), PipeResult, RunPipeStep, SerializedMerger (+23 more)

## Knowledge Gaps
- **106 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+101 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 138 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `StepGenerator` to `pipe.ts`, `helpers.ts`, `package.json`, `crossEncoderReranker.ts`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `StepGenerator` to `pipe.ts`, `helpers.ts`, `crossEncoderReranker.ts`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Why does `pg` connect `package.json` to `anchor.ts`, `helpers.ts`, `postgresSourceAnchorRepo.test.ts`, `seedMarkdownFolder.ts`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Are the 17 inferred relationships involving `result()` (e.g. with `crossEncoderReranker.test.ts` and `embedder/model.test.ts`) actually correct?**
  _`result()` has 17 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _106 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `anchor.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06922675026123302 - nodes in this community are weakly interconnected._
- **Should `StepGenerator` be split into smaller, more focused modules?**
  _Cohesion score 0.06666666666666667 - nodes in this community are weakly interconnected._