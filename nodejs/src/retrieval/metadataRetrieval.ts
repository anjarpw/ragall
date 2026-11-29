import { z } from "zod"
import type { MetadataAnchorRepo } from "../contracts/repository.js"
import type { AND_OR, MetadataTuple } from "../models/anchor.js"
import type { StepGenerator } from "../pipe.js"

export type MetadataRetrievalParams = {
    metadataTuples: MetadataTuple[]
    type: AND_OR
    basedOnPrevious: boolean
}

export class MetadataRetrieval {
    constructor(private readonly mr: MetadataAnchorRepo) { }

    getStepGenerator(): StepGenerator<MetadataRetrievalParams> {
        const generator: StepGenerator<MetadataRetrievalParams> = {
            identifier: "metadata",
            description: "Filters by metadata, without ranking by relevance. "
                + "Params: metadataTuples (list of {key, value}; leave value out to match any value of the key), "
                + "type (\"AND\" needs all of them, \"OR\" any, default \"AND\"), "
                + "basedOnPrevious (true searches only within the previous step's anchors, false searches everything). When true, keeps their order.",
            paramNames: ["metadataTuples", "type", "basedOnPrevious"],
            availableProps: z.strictObject({
                metadataTuples: z.array(z.strictObject({
                    key: z.string().min(1),
                    value: z.string().optional(),
                })).min(1),
                type: z.enum(["AND", "OR"]).default("AND"),
                basedOnPrevious: z.boolean(),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    const { metadataTuples, type, basedOnPrevious } = params
                    if (!basedOnPrevious) {
                        return this.mr.listByKeyValues(metadataTuples, type)
                    }

                    if (previousAnchorIds.length === 0) {
                        return []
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
