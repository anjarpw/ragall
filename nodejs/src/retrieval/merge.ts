import { z } from "zod"
import { StepGenerator } from "../libraries/generator/index.js"
import type { AnyRetrievedAnchor, RetrievedFusedAnchor } from "../models/index.js"
import { Pipe, StepCatalog, type SerializedMerger, type SerializedStep } from "../libraries/pipe/index.js"
import { traceInPipe } from "../libraries/pipe/trace.js"
import { topK } from "./params.js"

export type MergeParams = {
    pipes: Record<string, SerializedStep[]> // key: pipeKey. Each pipe gives a ranked list to merge
    merger: SerializedMerger
    topK: number
}

// the shape shared by a serialized step and a serialized merger
export const serialized = z.strictObject({
    identifier: z.string().describe("Which step or merger."),
    description: z.string().default("").describe("Ignored when read."),
    params: z.record(z.string(), z.unknown()).default({}).describe("Its params."),
})

/** Two of the registered searches, merged by the first registered merger: alone, then with a longer pipe. */
function mergeSamples(catalog: StepCatalog) {
    const [first, second] = catalog.sampleSteps(false)
    const merger = catalog.listMergers()[0]?.samples[0]
    if (!first || !second || !merger) {
        return []
    }
    const [then] = catalog.sampleSteps(true)
    return [
        {
            description: "Merge the rankings of two searches.",
            params: { pipes: { first: [first], second: [second] }, merger, topK: 10 },
        },
        {
            description: "A pipe can have several steps.",
            params: { pipes: { first: then ? [first, then] : [first], second: [second] }, merger, topK: 5 },
        },
    ]
}

export class Merge {
    /** catalog: where the inner steps and mergers are looked up. Left out, it is the shared one. */
    constructor(private readonly catalog?: StepCatalog) { }

    getStepGenerator(): StepGenerator<MergeParams> {
        return new StepGenerator({
            identifier: "merge",
            description: `
                Runs several pipes on the same input and merges their rankings into one.
                Use it to combine searches that are good at different things, e.g. vector and bm25.
            `,
            samples: () => mergeSamples(this.catalog ?? StepCatalog.instance()),
            availableProps: z.strictObject({
                pipes: z.record(z.string(), z.array(serialized).min(1))
                    .refine(pipes => Object.keys(pipes).length >= 2, { error: issue => tooFewPipes(issue.input) })
                    .describe(`
                        Two or more pipes, each a name you choose mapped to its list of steps.
                        Every pipe is given the previous step's anchors.
                    `),
                // an LLM often leaves it out, and this one suits any searches
                merger: serialized.prefault({ identifier: "rrf" }).describe("The merging method, one of the available mergers."),
                topK: topK(10),
            }),
            generatePipeStep: params => {
                // built now, so that a bad merger or inner step fails before anything runs
                const catalog = this.catalog ?? StepCatalog.instance()
                const merger = catalog.parseMerger(params.merger)
                const pipes = Object.entries(params.pipes).map(([pipeKey, steps]) =>
                    [pipeKey, new Pipe(...catalog.parseSteps(steps))] as const)

                return {
                    params: {
                        ...params,
                        pipes: Object.fromEntries(pipes.map(([pipeKey, pipe]) => [pipeKey, pipe.describe()])),
                        merger: merger.serialized,
                    },
                    run: async previousAnchorIds => {
                        const lists = await Promise.all(pipes.map(async ([pipeKey, pipe]) => {
                            const result = await traceInPipe(pipeKey, () => pipe.run(previousAnchorIds))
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
        })
    }
}

/** An LLM often puts all its searches in one pipe, so this shows it how to give each its own. */
function tooFewPipes(pipes: unknown): string {
    const message = "needs at least two pipes"
    const [only] = Object.entries((pipes ?? {}) as Record<string, SerializedStep[]>)
    if (!only || only[1].length < 2) {
        return message
    }
    const [name, steps] = only
    const apart = steps.map(({ identifier }, i) => `"${identifier}_${i + 1}": [{"identifier": "${identifier}", ...}]`)
    return `${message}, but "${name}" has all ${steps.length} steps, which run one after the other. `
        + `To run them side by side, close the list after each step: {${apart.join(", ")}}`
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
