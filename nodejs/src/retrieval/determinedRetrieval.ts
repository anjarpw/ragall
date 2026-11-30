import { z } from "zod"
import type { SourceAnchorRepo } from "../contracts/repository.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { RetrievedDeterminedAnchor } from "../models/anchor.js"

export type DeterminedRetrievalParams = {
    list: string[] // anchorIds, best first
}

export class DeterminedRetrieval {
    constructor(private readonly sr: SourceAnchorRepo) { }

    getStepGenerator(): StepGenerator<DeterminedRetrievalParams> {
        return new StepGenerator({
            identifier: "determined",
            description: `
                Starts from anchors you already have, given by their ids, in the order given.
                Ignores the previous step. Follow it with a search using basedOnPrevious true
                to search only through these anchors.
            `,
            samples: [
                { description: "Start from a known anchor.", params: { list: ["<an anchorId>"] } },
                { description: "Start from several anchors, best first.", params: { list: ["<the best anchorId>", "<the next anchorId>"] } },
            ],
            availableProps: z.strictObject({
                list: z.array(z.string().min(1)).min(1).describe(`
                    The anchorIds, best first. Ids that do not exist are left out.
                `),
            }),
            generatePipeStep: params => ({
                params,
                run: async (): Promise<RetrievedDeterminedAnchor[]> => {
                    const anchorIds = [...new Set(params.list)]
                    const found = await this.sr.listWithoutSource(anchorIds)
                    // the repo may return any order, so restore the given one
                    const byId = new Map(found.map(anchor => [anchor.anchorId, anchor]))
                    return anchorIds.flatMap(id => {
                        const anchor = byId.get(id)
                        if (!anchor) {
                            return []
                        }
                        return [{ ...anchor, retrieval: { method: "determined" } }]
                    })
                },
            }),
        })
    }
}
