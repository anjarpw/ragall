import { z } from "zod"
import type { SourceAnchorRepo } from "../contracts/repository.js"
import type { Reranker } from "../contracts/reranker.js"
import type { SignedNorm } from "../models/anchor.js"
import type { StepGenerator } from "../pipe.js"

export type RerankParams = {
    query: string
    minRank: SignedNorm
    topK: number
}

export class RerankRetrieval {
    constructor(private readonly reranker: Reranker, private readonly sr: SourceAnchorRepo) { }

    getStepGenerator(): StepGenerator<RerankParams> {
        const generator: StepGenerator<RerankParams> = {
            identifier: "rerank",
            description: "Re-orders the previous step's anchors by how relevant their source is to the query. "
                + "More precise than search but slow, so use it on a short list. Does not find new anchors. "
                + "Params: query (text), minRank (drop anchors ranked lower, -1 to 1, default -1), topK (default 5).",
            paramNames: ["query", "minRank", "topK"],
            availableProps: z.strictObject({
                query: z.string().min(1),
                minRank: z.number().min(-1).max(1).default(-1),
                topK: z.number().int().positive().default(5),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    if (previousAnchorIds.length === 0) {
                        return []
                    }

                    const sources = await this.sr.list(previousAnchorIds)
                    const ranked = await this.reranker.rerank(params.query, sources)

                    return ranked
                        .filter(anchor => anchor.retrieval.rank >= params.minRank)
                        .sort((a, b) => b.retrieval.rank - a.retrieval.rank)
                        .slice(0, params.topK)
                },
            }),
        }
        return generator
    }
}
