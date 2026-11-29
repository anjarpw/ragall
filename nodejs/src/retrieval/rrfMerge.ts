import { z } from "zod"
import type { AnyRetrievedAnchor, RetrievedFusedAnchor } from "../models/anchor.js"
import { Pipe, StepCatalog, type SerializedStep, type StepGenerator } from "../pipe.js"

export type RRFParams = {
    pipes: SerializedStep[][] // each one is a ranked list to merge
    k: number
    topK: number
}

export class RRFMerge {
    getStepGenerator(): StepGenerator<RRFParams> {
        const generator: StepGenerator<RRFParams> = {
            identifier: "rrf",
            description: "Runs several pipes on the same input and merges their rankings with Reciprocal Rank Fusion. "
                + "Use it to combine searches that are good at different things, e.g. vector and bm25. "
                + "Params: pipes (two or more lists of {identifier, params} steps), "
                + "k (higher flattens the advantage of top ranks, default 60), topK (default 10).",
            paramNames: ["pipes", "k", "topK"],
            availableProps: z.strictObject({
                pipes: z.array(z.array(z.strictObject({
                    identifier: z.string(),
                    description: z.string().default(""),
                    params: z.record(z.string(), z.unknown()).default({}),
                })).min(1)).min(2),
                k: z.number().positive().default(60),
                topK: z.number().int().positive().default(10),
            }),
            generatePipeStep: params => {
                // built now, so that a bad inner step fails before anything runs
                const pipes = params.pipes.map(steps => new Pipe(...StepCatalog.instance().parseSteps(steps)))

                return {
                    params: { ...params, pipes: pipes.map(pipe => pipe.describe()) },
                    generatorRef: generator,
                    run: async previousAnchorIds => {
                        const results = await Promise.all(pipes.map(pipe => pipe.run(previousAnchorIds)))
                        return fuse(results.map(result =>
                            // the latest retrieval of an anchor is the one from the pipe's last step
                            result.anchorIds.map(id => result.chronologicalRetrievalMap[id]!.at(-1)!),
                        ), params.k).slice(0, params.topK)
                    },
                }
            },
        }
        return generator
    }
}

/** score = sum over the lists of 1 / (k + rank), with rank starting at 1. */
function fuse(lists: AnyRetrievedAnchor[][], k: number): RetrievedFusedAnchor[] {
    const fused = new Map<string, RetrievedFusedAnchor>()

    lists.forEach((list, pipeIndex) => {
        list.forEach((anchor, i) => {
            let entry = fused.get(anchor.anchorId)
            if (!entry) {
                entry = { ...anchor, retrieval: { method: "merge:rrf", score: 0, contributions: [] } }
                fused.set(anchor.anchorId, entry)
            }
            const rank = i + 1
            entry.retrieval.score += 1 / (k + rank)
            entry.retrieval.contributions.push({ pipeIndex, rank, retrieval: anchor.retrieval })
        })
    })

    // the sort is stable: ties stay in the order they were first seen
    return [...fused.values()].sort((a, b) => b.retrieval.score - a.retrieval.score)
}
