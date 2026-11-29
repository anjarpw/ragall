import { z } from "zod"
import type { SourceAnchorRepo } from "../contracts/repository.js"
import type { StepGenerator } from "../pipe.js"

export type SourceRetrievalParams = Record<string, never> // takes no params

export class SourceRetrieval {
    constructor(private readonly sr: SourceAnchorRepo) { }

    getStepGenerator(): StepGenerator<SourceRetrievalParams> {
        const generator: StepGenerator<SourceRetrievalParams> = {
            identifier: "source",
            description: "Loads the source of the previous step's anchors, keeping their order. "
                + "Does not search, so it needs an earlier step or initial anchor ids.",
            paramNames: [],
            availableProps: z.strictObject({}),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    if (previousAnchorIds.length === 0) {
                        return []
                    }

                    const found = await this.sr.list(previousAnchorIds)
                    // the repo may return any order, so restore the previous ranking
                    const byId = new Map(found.map(anchor => [anchor.anchorId, anchor]))
                    return previousAnchorIds.flatMap(id => byId.get(id) ?? [])
                },
            }),
        }
        return generator
    }
}
