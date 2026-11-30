import { z } from "zod"
import type { VectorAnchorRepo } from "../contracts/repository.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { VectorSearch } from "../models/anchor.js"
import { basedOnPrevious, searchMethod, topK } from "./params.js"

export type VectorRetrievalParams = VectorSearch & {
    basedOnPrevious: boolean
}

export class VectorRetrieval {
    constructor(private readonly vr: VectorAnchorRepo) { }

    getStepGenerator(): StepGenerator<VectorRetrievalParams> {
        return new StepGenerator({
            identifier: "vector",
            description: `
                Semantic search: finds anchors similar in meaning to the query.
                Weak on exact names and codes.
            `,
            samples: [
                { description: "Search everything by meaning.", params: { query: "how is an irregular heart rhythm treated", topK: 10, basedOnPrevious: false } },
                { description: "Search within the previous results, exactly.", params: { query: "side effects of blood thinners", topK: 5, method: "COMPUTE", basedOnPrevious: true } },
            ],
            availableProps: z.strictObject({
                query: z.string().min(1).describe("The text to search for."),
                threshold: z.number().min(-1).max(1).default(0).describe("The minimum similarity."),
                topK: topK(10),
                method: searchMethod("HNSW"),
                basedOnPrevious,
            }),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    const { query, threshold, topK, method, basedOnPrevious } = params
                    if (basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }
                    const whitelist = basedOnPrevious ? previousAnchorIds : undefined
                    return this.vr.list(query, threshold, topK, method, whitelist)
                },
            }),
        })
    }
}
