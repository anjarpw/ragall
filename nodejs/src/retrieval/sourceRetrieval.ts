import { z } from "zod"
import type { SourceAnchorRepo } from "../contracts/index.js"
import { StepGenerator } from "../libraries/generator/index.js"

export type SourceRetrievalParams = {
    includeSource: boolean
}// takes no params

export class SourceRetrieval {
    constructor(private readonly sr: SourceAnchorRepo) { }

    getStepGenerator(): StepGenerator<SourceRetrievalParams> {
        return new StepGenerator({
            identifier: "source",
            description: `
                Loads the source of the previous step's anchors, keeping their order.
                Does not search, so it needs an earlier step or initial anchor ids.
                Use it last, with includeSource true, when the pipe does not end with a step that ranks by the text.
            `,
            samples: [
                { description: "Pass on the previous results with their source text.", params: { includeSource: true } },
                { description: "Pass on the previous results without their source text.", params: { includeSource: false } },
            ],
            needsPrevious: true,
            loadsText: true,
            availableProps: z.strictObject({
                includeSource: z.boolean().describe("true also loads the text, which can be long; false gives the anchors without it.")
            }),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    const { includeSource } = params
                    if (previousAnchorIds.length === 0) {
                        return []
                    }

                    const found = includeSource ? await this.sr.list(previousAnchorIds): await this.sr.listWithoutSource(previousAnchorIds)
                    // the repo may return any order, so restore the previous ranking
                    const byId = new Map(found.map(anchor => [anchor.anchorId, anchor]))
                    return previousAnchorIds.flatMap(id => byId.get(id) ?? [])
                },
            }),
        })
    }
}
