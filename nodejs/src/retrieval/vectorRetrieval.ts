import { z } from "zod"
import type { VectorAnchorRepo } from "../contracts/repository.js"
import type { VectorSearch } from "../models/anchor.js"
import type { StepGenerator } from "../pipe.js"

export class VectorRetrieval {
    constructor(private readonly vr: VectorAnchorRepo) { }

    getStepGenerator(): StepGenerator<VectorSearch> {
        const generator: StepGenerator<VectorSearch> = {
            identifier: "vector",
            description: "Semantic search: finds anchors similar in meaning to the query. Weak on exact names and codes. "
                + "Params: query (text), threshold (minimum similarity, -1 to 1, default 0), topK (default 10).",
            paramNames: ["query", "threshold", "topK"],
            availableProps: z.strictObject({
                query: z.string().min(1),
                threshold: z.number().min(-1).max(1).default(0),
                topK: z.number().int().positive().default(10),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    const { query, threshold, topK } = params
                    const whitelist = previousAnchorIds.length > 0 ? previousAnchorIds : undefined
                    return this.vr.list(query, threshold, topK, whitelist)
                },
            }),
        }
        return generator
    }
}
