import { z } from "zod"
import type { Merger } from "../contracts/merger.js"
import { MergerGenerator } from "../libraries/generator/generator.js"

export type RRFParams = {
    k: number
}

/** Reciprocal Rank Fusion: score = sum over the lists of 1 / (k + rank), with rank starting at 1. */
export class RRFMerger implements Merger {
    constructor(private readonly k: number) { }

    async merge(sorts: Record<string, string[]>): Promise<string[]> {
        const scores = new Map<string, number>()
        for (const ids of Object.values(sorts)) {
            ids.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (this.k + i + 1)))
        }

        // the sort is stable: ties stay in the order they were first seen
        return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id)
    }

    static getMergerGenerator(): MergerGenerator<RRFParams> {
        return new MergerGenerator({
            identifier: "rrf",
            description: `
                Reciprocal Rank Fusion: favors anchors ranked high in several lists.
            `,
            samples: [
                { description: "The usual constant.", params: { k: 60 } },
                { description: "Give the top ranks more weight.", params: { k: 10 } },
            ],
            availableProps: z.strictObject({
                k: z.number().positive().default(60).describe("A higher k flattens the advantage of top ranks."),
            }),
            generateMerger: params => new RRFMerger(params.k),
        })
    }
}
