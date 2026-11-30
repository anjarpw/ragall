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

/** Fills the StepCatalog with every step and merger, over the samples' storage. Call it once. */
export function registerSteps(db: Queryable, sourceStoreDir: string): StepCatalog {
    const sources = new PostgresSourceAnchorRepo(db, new FileExternalSourceRepo(sourceStoreDir))
    const embedder = new TransformersEmbedder() // the same model as when seeding
    const reranker = new CrossEncoderReranker(new TransformersCrossEncoder())

    const catalog = StepCatalog.instance()
    const steps = [
        new VectorRetrieval(new PostgresVectorAnchorRepo(db, embedder)).getStepGenerator(),
        new BM25Retrieval(new PostgresBM25AnchorRepo(db)).getStepGenerator(),
        new MetadataRetrieval(new PostgresMetadataAnchorRepo(db)).getStepGenerator(),
        // the first step here that needs an earlier one is the one in the guide's example
        new RerankRetrieval(reranker, sources).getStepGenerator(),
        ...new GraphRetrieval(new PostgresGraphAnchorRepo(db, embedder)).getStepGenerators(),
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
