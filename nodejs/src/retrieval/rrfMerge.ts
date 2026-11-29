import { z } from "zod"
import type { AnyRetrievedAnchor, RetrievedFusedAnchor } from "../models/anchor.js"
import { Pipe, StepCatalog, type SerializedStep, type StepGenerator } from "../pipe.js"

/** A pipe with this key stands for the previous step's results. It takes no steps. Needs the "source" step. */
const PREV = "_PREV"

export type RRFParams = {
    pipes: Record<string, SerializedStep[]> // key: pipeKey. Each pipe gives a ranked list to merge
    k: number
    topK: number
}

export class RRFMerge {
    getStepGenerator(): StepGenerator<RRFParams> {
        const generator: StepGenerator<RRFParams> = {
            identifier: "rrf",
            description: "Runs several pipes on the same input and merges their rankings with Reciprocal Rank Fusion. "
                + "Use it to combine searches that are good at different things, e.g. vector and bm25. "
                + "Params: pipes (an object with two or more entries, each a name you choose "
                + "mapped to a list of {identifier, params} steps; "
                + "the name _PREV with an empty list also merges in the previous step's results), "
                + "k (higher flattens the advantage of top ranks, default 60), topK (default 10).",
            paramNames: ["pipes", "k", "topK"],
            availableProps: z.strictObject({
                pipes: z.record(z.string(), z.array(z.strictObject({
                    identifier: z.string(),
                    description: z.string().default(""),
                    params: z.record(z.string(), z.unknown()).default({}),
                }))).superRefine((pipes, ctx) => {
                    if (Object.keys(pipes).length < 2) {
                        ctx.addIssue({ code: "custom", message: "needs at least two pipes" })
                    }
                    for (const [pipeKey, steps] of Object.entries(pipes)) {
                        if ((pipeKey === PREV) !== (steps.length === 0)) {
                            const message = pipeKey === PREV ? "must be an empty list" : "needs at least one step"
                            ctx.addIssue({ code: "custom", path: [pipeKey], message })
                        }
                    }
                }),
                k: z.number().positive().default(60),
                topK: z.number().int().positive().default(10),
            }),
            generatePipeStep: params => {
                // built now, so that a bad inner step fails before anything runs
                const pipes = Object.entries(params.pipes).map(([pipeKey, steps]) => {
                    // "source" loads the previous ids and keeps their order
                    const actual = pipeKey === PREV ? [{ identifier: "source", description: "", params: {} }] : steps
                    return [pipeKey, new Pipe(...StepCatalog.instance().parseSteps(actual))] as const
                })

                return {
                    params: {
                        ...params,
                        pipes: Object.fromEntries(pipes.map(([pipeKey, pipe]) => [pipeKey, pipeKey === PREV ? [] : pipe.describe()])),
                    },
                    generatorRef: generator,
                    run: async previousAnchorIds => {
                        const lists = await Promise.all(pipes.map(async ([pipeKey, pipe]) => {
                            const result = await pipe.run(previousAnchorIds)
                            // the latest retrieval of an anchor is the one from the pipe's last step
                            const anchors = result.anchorIds.map(id => result.chronologicalRetrievalMap[id]!.at(-1)!)
                            return [pipeKey, anchors] as const
                        }))
                        return fuse(lists, params.k).slice(0, params.topK)
                    },
                }
            },
        }
        return generator
    }
}

/** score = sum over the lists of 1 / (k + rank), with rank starting at 1. */
function fuse(lists: (readonly [pipeKey: string, AnyRetrievedAnchor[]])[], k: number): RetrievedFusedAnchor[] {
    const fused = new Map<string, RetrievedFusedAnchor>()

    lists.forEach(([pipeKey, list]) => {
        list.forEach((anchor, i) => {
            let entry = fused.get(anchor.anchorId)
            if (!entry) {
                entry = { ...anchor, retrieval: { method: "merge:rrf", score: 0, contributions: [] } }
                fused.set(anchor.anchorId, entry)
            }
            const rank = i + 1
            entry.retrieval.score += 1 / (k + rank)
            entry.retrieval.contributions.push({ pipeKey, rank, retrieval: anchor.retrieval })
        })
    })

    // the sort is stable: ties stay in the order they were first seen
    return [...fused.values()].sort((a, b) => b.retrieval.score - a.retrieval.score)
}
