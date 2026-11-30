# Graph Report - ragall  (2026-11-30)

## Corpus Check
- Corpus is ~25,387 words - fits in a single context window. You may not need a graph.

## Summary
- 431 nodes · 1254 edges · 13 communities (11 shown, 2 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 72 edges (avg confidence: 0.84)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Postgres Repos and Anchor Models
- Pipeline and Mergers
- Retrieval Step Generators
- Test Helpers and Test Database
- Source Anchor Repository
- NPM Package Manifest
- Cross-Encoder Reranking
- BM25 Repo and README
- Transformers Embedder
- TypeScript Build Config
- TypeScript Test Config

## God Nodes (most connected - your core abstractions)
1. `StepGenerator` - 38 edges
2. `ids()` - 22 edges
3. `zod` - 19 edges
4. `result()` - 19 edges
5. `SourceAnchorRepo` - 18 edges
6. `MergerGenerator` - 18 edges
7. `StepCatalog` - 18 edges
8. `PostgresSourceAnchorRepo` - 18 edges
9. `toAnchorBase()` - 17 edges
10. `Queryable` - 17 edges

## Surprising Connections (you probably didn't know these)
- `PostgresGraphAnchorRepo` --implements--> `Anchor-first indexing (upsert/remove)`  [INFERRED]
  nodejs/src/repo/postgres/postgresGraphAnchorRepo.ts → nodejs/src/repo/postgres/README.md
- `PostgresMetadataAnchorRepo` --implements--> `Anchor-first indexing (upsert/remove)`  [INFERRED]
  nodejs/src/repo/postgres/postgresMetadataAnchorRepo.ts → nodejs/src/repo/postgres/README.md
- `PostgresSourceAnchorRepo` --references--> `source_hash staleness check`  [EXTRACTED]
  nodejs/src/repo/postgres/postgresSourceAnchorRepo.ts → nodejs/src/repo/postgres/README.md
- `PostgresVectorAnchorRepo` --implements--> `Anchor-first indexing (upsert/remove)`  [INFERRED]
  nodejs/src/repo/postgres/postgresVectorAnchorRepo.ts → nodejs/src/repo/postgres/README.md
- `Embedding dimensions constraint` --rationale_for--> `createSchema()`  [EXTRACTED]
  nodejs/src/repo/postgres/README.md → nodejs/src/repo/postgres/schema.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Anchor table with its retrieval index tables** — nodejs_src_repo_postgres_readme_anchors, nodejs_src_repo_postgres_readme_vector_anchors, nodejs_src_repo_postgres_readme_bm25_anchors, nodejs_src_repo_postgres_readme_metadata_anchors, nodejs_src_repo_postgres_readme_graph_vertex_anchors [EXTRACTED 1.00]
- **Set up, index and search flow** — nodejs_src_repo_postgres_schema_createschema, nodejs_src_repo_postgres_postgressourceanchorrepo_postgressourceanchorrepo, nodejs_src_libraries_embedder_transformersembedder_transformersembedder, nodejs_src_repo_postgres_postgresvectoranchorrepo_postgresvectoranchorrepo [EXTRACTED 1.00]

## Communities (13 total, 2 thin omitted)

### Community 0 - "Postgres Repos and Anchor Models"
Cohesion: 0.06
Nodes (51): Embedder, GraphAnchorRepo, MetadataAnchorRepo, VectorAnchorRepo, AnchorBase, AND, AND_OR, BM25Map (+43 more)

### Community 1 - "Pipeline and Mergers"
Cohesion: 0.06
Nodes (32): Merger, MergerGenerator, ExcludeMerger, ExcludeParams, RRFMerger, RRFParams, AnyRetrievedAnchor, RetrievedFusedAnchor (+24 more)

### Community 2 - "Retrieval Step Generators"
Cohesion: 0.07
Nodes (31): BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGeneratorConfig, Params, renderProperties() (+23 more)

### Community 3 - "Test Helpers and Test Database"
Cohesion: 0.14
Nodes (29): BM25Retrieval, MetadataRetrieval, VectorRetrieval, params(), anchor(), build(), ids(), range() (+21 more)

### Community 4 - "Source Anchor Repository"
Cohesion: 0.11
Nodes (14): ExternalSourceRepo, SourceAnchorRepo, RetrievedBaseAnchor, RetrievedSourceAnchor, hashSource(), PostgresSourceAnchorRepo, DeterminedRetrieval, AnchorRow (+6 more)

### Community 5 - "NPM Package Manifest"
Cohesion: 0.06
Nodes (32): author, dependencies, @huggingface/transformers, pg, zod, description, devDependencies, @electric-sql/pglite (+24 more)

### Community 6 - "Cross-Encoder Reranking"
Cohesion: 0.12
Nodes (13): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+5 more)

### Community 7 - "BM25 Repo and README"
Cohesion: 0.12
Nodes (17): BM25AnchorRepo, BM25Stats, BM25Anchor, PostgresBM25AnchorRepo, Postgres repositories README, Anchor (one retrievable piece of a source), Anchor-first indexing (upsert/remove), anchors table (+9 more)

### Community 8 - "Transformers Embedder"
Cohesion: 0.19
Nodes (7): DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, @huggingface/transformers

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

## Knowledge Gaps
- **88 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+83 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 111 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `Retrieval Step Generators` to `Pipeline and Mergers`, `Test Helpers and Test Database`, `NPM Package Manifest`?**
  _High betweenness centrality (0.091) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `Retrieval Step Generators` to `Pipeline and Mergers`, `Test Helpers and Test Database`, `Source Anchor Repository`?**
  _High betweenness centrality (0.070) - this node is a cross-community bridge._
- **Why does `PostgresVectorAnchorRepo` connect `Postgres Repos and Anchor Models` to `Transformers Embedder`, `Test Helpers and Test Database`, `BM25 Repo and README`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Are the 17 inferred relationships involving `result()` (e.g. with `crossEncoderReranker.test.ts` and `embedder/model.test.ts`) actually correct?**
  _`result()` has 17 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _88 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Postgres Repos and Anchor Models` be split into smaller, more focused modules?**
  _Cohesion score 0.05702970297029703 - nodes in this community are weakly interconnected._
- **Should `Pipeline and Mergers` be split into smaller, more focused modules?**
  _Cohesion score 0.0601404741000878 - nodes in this community are weakly interconnected._