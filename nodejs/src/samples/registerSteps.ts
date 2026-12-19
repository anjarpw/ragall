import type {
    BM25AnchorRepo, GraphAnchorRepo, MetadataAnchorRepo, SourceAnchorRepo, VectorAnchorRepo,
} from "../contracts/repository.js"
import { TransformersCrossEncoder } from "../libraries/crossEncoder/crossEncoder.js"
import { CrossEncoderReranker } from "../libraries/crossEncoder/crossEncoderReranker.js"
import { TransformersEmbedder } from "../libraries/embedder/transformersEmbedder.js"
import { FileExternalSourceRepo } from "../libraries/externalSource/fileExternalSourceRepo.js"
import { StepCatalog } from "../libraries/pipe/pipe.js"
import { ExcludeMerger } from "../merger/excludeMerger.js"
import { RRFMerger } from "../merger/rrfMerger.js"
import type { Queryable } from "../repo/postgres/db.js"
import { PostgresBM25AnchorRepo } from "../repo/postgres/postgresBM25AnchorRepo.js"
import { PostgresGraphAnchorRepo } from "../repo/postgres/postgresGraphAnchorRepo.js"
import { PostgresMetadataAnchorRepo } from "../repo/postgres/postgresMetadataAnchorRepo.js"
import { PostgresSourceAnchorRepo } from "../repo/postgres/postgresSourceAnchorRepo.js"
import { PostgresVectorAnchorRepo } from "../repo/postgres/postgresVectorAnchorRepo.js"
import { BM25Retrieval } from "../retrieval/bm25Retrieval.js"
import { DeterminedRetrieval } from "../retrieval/determinedRetrieval.js"
import { Exclude } from "../retrieval/exclude.js"
import { GraphRetrieval } from "../retrieval/graphRetrieval.js"
import { Merge } from "../retrieval/merge.js"
import { MetadataRetrieval } from "../retrieval/metadataRetrieval.js"
import { RerankRetrieval } from "../retrieval/rerankRetrieval.js"
import { SourceRetrieval } from "../retrieval/sourceRetrieval.js"
import { VectorRetrieval } from "../retrieval/vectorRetrieval.js"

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
