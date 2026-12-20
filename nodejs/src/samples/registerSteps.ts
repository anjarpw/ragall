import type {
    BM25AnchorRepo, GraphAnchorRepo, MetadataAnchorRepo, SourceAnchorRepo, VectorAnchorRepo,
} from "../contracts/index.js"
import { TransformersCrossEncoder, CrossEncoderReranker } from "../libraries/crossEncoder/index.js"
import { TransformersEmbedder } from "../libraries/embedder/index.js"
import { FileExternalSourceRepo } from "../libraries/externalSource/index.js"
import { StepCatalog } from "../libraries/pipe/index.js"
import { ExcludeMerger, RRFMerger } from "../merger/index.js"
import {
    PostgresBM25AnchorRepo, PostgresGraphAnchorRepo, PostgresMetadataAnchorRepo, PostgresSourceAnchorRepo,
    PostgresVectorAnchorRepo, type Queryable,
} from "../repo/postgres/index.js"
import {
    BM25Retrieval, DeterminedRetrieval, Exclude, GraphRetrieval, Merge, MetadataRetrieval, RerankRetrieval,
    SourceRetrieval, VectorRetrieval,
} from "../retrieval/index.js"

export type AnchorRepos = {
    sources: SourceAnchorRepo
    vectors: VectorAnchorRepo
    bm25: BM25AnchorRepo
    metadata: MetadataAnchorRepo
    graph: GraphAnchorRepo
}

/** Fills the StepCatalog with every step and merger, over the samples' Postgres storage. Call it once. */
export function registerSteps(db: Queryable, sourceStoreDir: string): StepCatalog {
    const embedder = new TransformersEmbedder() // the same model as when seeding
    return registerStepsOver({
        sources: new PostgresSourceAnchorRepo(db, new FileExternalSourceRepo(sourceStoreDir)),
        vectors: new PostgresVectorAnchorRepo(db, embedder),
        bm25: new PostgresBM25AnchorRepo(db),
        metadata: new PostgresMetadataAnchorRepo(db),
        graph: new PostgresGraphAnchorRepo(db, embedder),
    })
}

/** The same over any storage. Call one of the two, once. */
export function registerStepsOver({ sources, vectors, bm25, metadata, graph }: AnchorRepos): StepCatalog {
    const reranker = new CrossEncoderReranker(new TransformersCrossEncoder())

    const catalog = StepCatalog.instance()
    const steps = [
        new VectorRetrieval(vectors).getStepGenerator(),
        new BM25Retrieval(bm25).getStepGenerator(),
        new MetadataRetrieval(metadata).getStepGenerator(),
        // the first step here that needs an earlier one is the one in the guide's example
        new RerankRetrieval(reranker, sources).getStepGenerator(),
        ...new GraphRetrieval(graph).getStepGenerators(),
        new DeterminedRetrieval(sources).getStepGenerator(),
        new SourceRetrieval(sources).getStepGenerator(),
        new Merge().getStepGenerator(),
        new Exclude().getStepGenerator(),
    ]
    for (const step of steps) {
        catalog.register("StepGenerator", step)
    }
    catalog.register("MergerGenerator", RRFMerger.getMergerGenerator())
    catalog.register("MergerGenerator", ExcludeMerger.getMergerGenerator())
    return catalog
}
