import { z } from "zod"
import { StepGenerator } from "../libraries/generator/index.js"
import { StepCatalog, type SerializedStep } from "../libraries/pipe/index.js"
import { Merge, serialized } from "./merge.js"

export type ExcludeStepParams = {
    pipes: SerializedStep[] // each one is run on its own, and what it finds is removed
}

/** Removes what the first registered search finds, then what either of the first two finds. */
function excludeSamples(catalog: StepCatalog) {
    const [first, second] = catalog.sampleSteps(false)
    if (!first || !second) {
        return []
    }
    return [
        { description: "Remove what a search finds.", params: { pipes: [first] } },
        { description: "Remove what either of two searches finds.", params: { pipes: [first, second] } },
    ]
}

/**
 * Shorthand for a merge step with the exclude merger.
 * Needs the "source" step and the "exclude" merger in the catalog.
 */
export class Exclude {
    /** catalog: where the inner steps are looked up. Left out, it is the shared one. */
    constructor(private readonly catalog?: StepCatalog) { }

    getStepGenerator(): StepGenerator<ExcludeStepParams> {
        return new StepGenerator({
            identifier: "exclude",
            description: `
                Removes anchors from the previous step's results, keeping the order of the rest.
                Needs an earlier step or initial anchor ids.
            `,
            samples: () => excludeSamples(this.catalog ?? StepCatalog.instance()),
            needsPrevious: true,
            availableProps: z.strictObject({
                pipes: z.array(serialized).min(1).describe(`
                    The steps that find what to remove. Each one runs on its own,
                    given the previous step's anchors, and every anchor any of them finds is removed.
                `),
            }),
            generatePipeStep: params => {
                const dropped = params.pipes.map((step, i) => [`drop${i}`, step] as const)
                const dropKeys = dropped.map(([pipeKey]) => pipeKey)

                const merge = new Merge(this.catalog).getStepGenerator().generatePipeStep({
                    pipes: {
                        // "source" stands for the previous results
                        keep: [{ identifier: "source", description: "", params: { includeSource: false } }],
                        ...Object.fromEntries(dropped.map(([pipeKey, step]) => [pipeKey, [step]])),
                    },
                    merger: { identifier: "exclude", description: "", params: { pipeKeys: dropKeys } },
                    topK: Number.MAX_SAFE_INTEGER, // excluding must not also truncate
                })

                return {
                    // the inner steps as merge built them, with defaults filled in
                    params: { pipes: dropKeys.map(pipeKey => merge.params.pipes[pipeKey]![0]!) },
                    run: async previousAnchorIds => {
                        // nothing to remove from, so do not search
                        if (previousAnchorIds.length === 0) {
                            return []
                        }
                        return merge.run(previousAnchorIds)
                    },
                }
            },
        })
    }
}
