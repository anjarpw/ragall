import { z } from "zod"
import type { AnyRetrievedAnchor, RetrievedFusedAnchor } from "../models/anchor.js"
import { Pipe, StepCatalog, type SerializedMerger, type SerializedStep, type StepGenerator } from "../pipe.js"

export type MergeParams = {
    pipes: Record<string, SerializedStep[]> // key: pipeKey. Each pipe gives a ranked list to merge
    merger: SerializedMerger
    topK: number
}

// the shape shared by a serialized step and a serialized merger
export const serialized = z.strictObject({
    identifier: z.string(),
    description: z.string().default(""),
    params: z.record(z.string(), z.unknown()).default({}),
})

export class Merge {
    getStepGenerator(): StepGenerator<MergeParams> {
        const generator: StepGenerator<MergeParams> = {
            identifier: "merge",
            description: "Runs several pipes on the same input and merges their rankings into one. "
                + "Use it to combine searches that are good at different things, e.g. vector and bm25. "
                + "Params: pipes (an object with two or more entries, each a name you choose "
                + "mapped to a list of {identifier, params} steps), "
                + "merger ({identifier, params} of the merging method), topK (default 10).",
            paramNames: ["pipes", "merger", "topK"],
            availableProps: z.strictObject({
                pipes: z.record(z.string(), z.array(serialized).min(1))
                    .refine(pipes => Object.keys(pipes).length >= 2, "needs at least two pipes"),
                merger: serialized,
                topK: z.number().int().positive().default(10),
            }),
            generatePipeStep: params => {
                // built now, so that a bad merger or inner step fails before anything runs
                const catalog = StepCatalog.instance()
                const merger = catalog.parseMerger(params.merger)
                const pipes = Object.entries(params.pipes).map(([pipeKey, steps]) =>
                    [pipeKey, new Pipe(...catalog.parseSteps(steps))] as const)

                return {
                    params: {
                        ...params,
                        pipes: Object.fromEntries(pipes.map(([pipeKey, pipe]) => [pipeKey, pipe.describe()])),
                        merger: merger.serialized,
                    },
                    generatorRef: generator,
                    run: async previousAnchorIds => {
                        const lists = await Promise.all(pipes.map(async ([pipeKey, pipe]) => {
                            const result = await pipe.run(previousAnchorIds)
                            // the latest retrieval of an anchor is the one from the pipe's last step
                            const anchors = result.anchorIds.map(id => result.chronologicalRetrievalMap[id]!.at(-1)!)
                            return [pipeKey, anchors] as const
                        }))
                        const ids = await merger.tool.merge(Object.fromEntries(
                            lists.map(([pipeKey, anchors]) => [pipeKey, anchors.map(anchor => anchor.anchorId)])))

                        return collect(lists, [...new Set(ids)].slice(0, params.topK), merger.serialized.identifier)
                    },
                }
            },
        }
        return generator
    }
}

/** Turns the merged ids back into anchors, recording where each one came from. */
function collect(
    lists: (readonly [pipeKey: string, AnyRetrievedAnchor[]])[],
    ids: string[],
    merger: string,
): RetrievedFusedAnchor[] {
    return ids.map(id => {
        const found = lists.flatMap(([pipeKey, anchors]) => {
            const i = anchors.findIndex(anchor => anchor.anchorId === id)
            return i < 0 ? [] : [{ pipeKey, rank: i + 1, anchor: anchors[i]! }]
        })
        if (found.length === 0) {
            throw new Error(`merger "${merger}" returned anchor "${id}", which no pipe found`)
        }

        return {
            ...found[0]!.anchor,
            retrieval: {
                method: "merge",
                merger,
                contributions: found.map(({ pipeKey, rank, anchor }) => ({ pipeKey, rank, retrieval: anchor.retrieval })),
            },
        }
    })
}
