import { z } from "zod"
import type { SerializedStep, StepGenerator } from "../pipe.js"
import { Merge, serialized } from "./merge.js"

export type ExcludeStepParams = {
    pipes: SerializedStep[] // each one is run on its own, and what it finds is removed
}

/**
 * Shorthand for a merge step with the exclude merger.
 * Needs the "source" step and the "exclude" merger in StepCatalog.
 */
export class Exclude {
    getStepGenerator(): StepGenerator<ExcludeStepParams> {
        const generator: StepGenerator<ExcludeStepParams> = {
            identifier: "exclude",
            description: "Removes anchors from the previous step's results, keeping the order of the rest. "
                + "Needs an earlier step or initial anchor ids. "
                + "Params: pipes (list of {identifier, params} steps; each runs on its own, "
                + "and every anchor any of them finds is removed).",
            paramNames: ["pipes"],
            availableProps: z.strictObject({
                pipes: z.array(serialized).min(1),
            }),
            generatePipeStep: params => {
                const dropped = params.pipes.map((step, i) => [`drop${i}`, step] as const)
                const dropKeys = dropped.map(([pipeKey]) => pipeKey)

                const merge = new Merge().getStepGenerator().generatePipeStep({
                    pipes: {
                        // "source" stands for the previous results
                        keep: [{ identifier: "source", description: "", params: {} }],
                        ...Object.fromEntries(dropped.map(([pipeKey, step]) => [pipeKey, [step]])),
                    },
                    merger: { identifier: "exclude", description: "", params: { pipeKeys: dropKeys } },
                    topK: Number.MAX_SAFE_INTEGER, // excluding must not also truncate
                })

                return {
                    // the inner steps as merge built them, with defaults filled in
                    params: { pipes: dropKeys.map(pipeKey => merge.params.pipes[pipeKey]![0]!) },
                    generatorRef: generator,
                    run: async previousAnchorIds => {
                        // nothing to remove from, so do not search
                        if (previousAnchorIds.length === 0) {
                            return []
                        }
                        return merge.run(previousAnchorIds)
                    },
                }
            },
        }
        return generator
    }
}
