import { z } from "zod"
import type { SourceAnchorRepo } from "../contracts/repository.js"
import type { Reranker } from "../contracts/reranker.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { SignedNorm } from "../models/anchor.js"
import { topK } from "./params.js"

export type RerankParams = {
    query: string
    minRank: SignedNorm // -1 to 1
    topK: number
}

export class RerankRetrieval {
    constructor(private readonly reranker: Reranker, private readonly sr: SourceAnchorRepo) { }

    getStepGenerator(): StepGenerator<RerankParams> {
        return new StepGenerator({
            identifier: "rerank",
            description: `
                Re-orders the previous step's anchors by how relevant their source is to the query.
                More precise than search but slow, so use it on a short list.
                Does not find new anchors.
            `,
            samples: [
                { description: "Keep the 5 that best answer the question.", params: { query: "how is an irregular heart rhythm treated", topK: 5 } },
                { description: "Drop the weak matches and keep up to 10.", params: { query: "side effects of blood thinners", minRank: 0.3, topK: 10 } },
            ],
            needsPrevious: true,
            availableProps: z.strictObject({
                query: z.string().min(1).describe("The text to rank against."),
                minRank: z.number().min(-1).max(1).default(-1).describe("Anchors ranked lower are dropped."),
                topK: topK(5),
            }),
            generatePipeStep: params => ({
                params,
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
        })
    }
}
