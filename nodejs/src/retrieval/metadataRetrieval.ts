import { z } from "zod"
import type { MetadataAnchorRepo } from "../contracts/repository.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { AND_OR, MetadataTuple } from "../models/anchor.js"
import { andOr, basedOnPrevious } from "./params.js"

export type MetadataRetrievalParams = {
    metadataTuples: MetadataTuple[]
    type: AND_OR
    basedOnPrevious: boolean
}

export class MetadataRetrieval {
    constructor(private readonly mr: MetadataAnchorRepo) { }

    getStepGenerator(): StepGenerator<MetadataRetrievalParams> {
        return new StepGenerator({
            identifier: "metadata",
            description: `
                Filters by metadata, without ranking by relevance.
                With basedOnPrevious true, keeps the previous step's order.
            `,
            samples: [
                { description: "Find everything in one folder.", params: { metadataTuples: [{ key: "folder", value: "cardiology" }], basedOnPrevious: false } },
                { description: "Keep the previous results that have an author, whoever it is.", params: { metadataTuples: [{ key: "author" }], basedOnPrevious: true } },
            ],
            availableProps: z.strictObject({
                metadataTuples: z.array(z.strictObject({
                    key: z.string().min(1).describe("The metadata key."),
                    value: z.string().optional().describe("Leave it out to match any value of the key."),
                })).min(1).describe("The metadata to match."),
                type: andOr("AND"),
                basedOnPrevious,
            }),
            generatePipeStep: params => ({
                params,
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
        })
    }
}
