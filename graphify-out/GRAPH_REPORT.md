# Graph Report - ragall  (2026-11-30)

## Corpus Check
- 66 files · ~26,143 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 1 file(s) not represented in the graph (top: (none) 1)

## Summary
- 436 nodes · 1249 edges · 13 communities (11 shown, 2 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 62 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d86772d9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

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
8. `toAnchorBase()` - 17 edges
9. `Queryable` - 17 edges
10. `anchor()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `graph()` --calls--> `GraphRetrieval`  [EXTRACTED]
  test/retrieval/basedOnPrevious.test.ts → src/retrieval/graphRetrieval.ts
- `fakeMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/pipe.test.ts → src/generator.ts
- `spyMerger()` --calls--> `MergerGenerator`  [EXTRACTED]
  test/retrieval/merge.test.ts → src/generator.ts
- `row()` --calls--> `hashSource()`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts
- `setup()` --calls--> `PostgresSourceAnchorRepo`  [EXTRACTED]
  test/repo/postgres/postgresSourceAnchorRepo.test.ts → src/repo/postgres/postgresSourceAnchorRepo.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Set up, index and search flow** — nodejs_src_repo_postgres_schema_createschema, nodejs_src_repo_postgres_postgressourceanchorrepo_postgressourceanchorrepo, nodejs_src_libraries_embedder_transformersembedder_transformersembedder, nodejs_src_repo_postgres_postgresvectoranchorrepo_postgresvectoranchorrepo [EXTRACTED 1.00]

## Communities (13 total, 2 thin omitted)

### Community 0 - "Postgres Repos and Anchor Models"
Cohesion: 0.09
Nodes (28): BM25Anchor, GraphAnchor, GraphVertex, MetadataAnchor, RetrievedBM25Anchor, SignedNorm, VectorAnchor, ANCHOR_COLUMNS (+20 more)

### Community 1 - "Pipeline and Mergers"
Cohesion: 0.05
Nodes (47): Merger, BaseGenerator, count(), describeType(), GeneratorConfig, JsonSchema, MergerGenerator, MergerGeneratorConfig (+39 more)

### Community 2 - "Retrieval Step Generators"
Cohesion: 0.06
Nodes (44): BM25AnchorRepo, BM25Stats, MetadataAnchorRepo, VectorAnchorRepo, AnchorBase, AND, AND_OR, BM25Map (+36 more)

### Community 3 - "Test Helpers and Test Database"
Cohesion: 0.09
Nodes (31): Embedder, DEFAULT_EMBEDDER_DIMENSIONS, DEFAULT_EMBEDDER_OPTIONS, EmbedderOptions, EmbedText, LoadEmbeddingModel, TransformersEmbedder, Vector (+23 more)

### Community 4 - "Source Anchor Repository"
Cohesion: 0.09
Nodes (15): ExternalSourceRepo, SourceAnchorRepo, RetrievedBaseAnchor, RetrievedDeterminedAnchor, RetrievedSourceAnchor, PostgresSourceAnchorRepo, DeterminedRetrieval, DeterminedRetrievalParams (+7 more)

### Community 5 - "NPM Package Manifest"
Cohesion: 0.06
Nodes (32): author, dependencies, @huggingface/transformers, pg, zod, description, devDependencies, @electric-sql/pglite (+24 more)

### Community 6 - "Cross-Encoder Reranking"
Cohesion: 0.13
Nodes (14): Reranker, CrossEncoder, CrossEncoderOptions, DEFAULT_CROSS_ENCODER_OPTIONS, LoadModel, ScoreBatch, TransformersCrossEncoder, AnchorToText (+6 more)

### Community 7 - "BM25 Repo and README"
Cohesion: 0.15
Nodes (12): `anchors`, Behaviour worth knowing, `bm25_anchors`: one row per anchor and keyword, Changing the schema, Getting started, `graph_vertex_anchors`: one row per connection, `metadata_anchors`: one row per anchor, key and value, Postgres repositories (+4 more)

### Community 8 - "Transformers Embedder"
Cohesion: 0.23
Nodes (4): GraphAnchorRepo, RetrievedGraphAnchor, GraphRetrieval, setup()

### Community 9 - "TypeScript Build Config"
Cohesion: 0.14
Nodes (13): compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir, skipLibCheck, sourceMap (+5 more)

### Community 10 - "TypeScript Test Config"
Cohesion: 0.29
Nodes (6): compilerOptions, noEmit, rootDir, extends, include, ./tsconfig.json

## Knowledge Gaps
- **97 isolated node(s):** `name`, `version`, `description`, `license`, `author` (+92 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 121 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `zod` connect `Retrieval Step Generators` to `Pipeline and Mergers`, `Source Anchor Repository`, `NPM Package Manifest`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Why does `StepGenerator` connect `Pipeline and Mergers` to `Transformers Embedder`, `Retrieval Step Generators`, `Source Anchor Repository`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **Are the 17 inferred relationships involving `result()` (e.g. with `crossEncoderReranker.test.ts` and `embedder/model.test.ts`) actually correct?**
  _`result()` has 17 INFERRED edges - model-reasoned connections that need verification._
- **What connects `name`, `version`, `description` to the rest of the system?**
  _97 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Postgres Repos and Anchor Models` be split into smaller, more focused modules?**
  _Cohesion score 0.0903954802259887 - nodes in this community are weakly interconnected._
- **Should `Pipeline and Mergers` be split into smaller, more focused modules?**
  _Cohesion score 0.05327281414237936 - nodes in this community are weakly interconnected._
- **Should `Retrieval Step Generators` be split into smaller, more focused modules?**
  _Cohesion score 0.06298904538341157 - nodes in this community are weakly interconnected._