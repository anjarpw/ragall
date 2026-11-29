import { z } from "zod"
import type { MetadataAnchorRepo } from "../contracts/repository.js"
import type { AND_OR, MetadataTuple } from "../models/anchor.js"
import type { StepGenerator } from "../pipe.js"

export type MetadataRetrievalParams = {
    metadataTuples: MetadataTuple[]
    type: AND_OR
}

export class MetadataRetrieval {
    constructor(private readonly mr: MetadataAnchorRepo) { }

    getStepGenerator(): StepGenerator<MetadataRetrievalParams> {
        const generator: StepGenerator<MetadataRetrievalParams> = {
            identifier: "metadata",
            description: "Filters by metadata, without ranking by relevance. Keeps the previous step's order. "
                + "Params: metadataTuples (list of {key, value}; leave value out to match any value of the key), "
                + "type (\"AND\" needs all of them, \"OR\" any, default \"AND\").",
            paramNames: ["metadataTuples", "type"],
            availableProps: z.strictObject({
                metadataTuples: z.array(z.strictObject({
                    key: z.string().min(1),
                    value: z.string().optional(),
                })).min(1),
                type: z.enum(["AND", "OR"]).default("AND"),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    const { metadataTuples, type } = params
                    if (previousAnchorIds.length === 0) {
                        return this.mr.listByKeyValues(metadataTuples, type)
                    }

                    const found = await this.mr.listByKeyValues(metadataTuples, type, previousAnchorIds)
                    // a filter must not lose the previous ranking
                    const byId = new Map(found.map(anchor => [anchor.anchorId, anchor]))
                    return previousAnchorIds.flatMap(id => byId.get(id) ?? [])
                },
            }),
        }
        return generator
    }
}
