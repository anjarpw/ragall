import { z } from "zod"
import type { Merger } from "../contracts/merger.js"
import { MergerGenerator } from "../libraries/generator/generator.js"

export type ExcludeParams = {
    pipeKeys: string[] // the pipes whose anchors are removed
}

/** Returns the anchors of the other pipes, minus those found by any pipe named in pipeKeys. */
export class ExcludeMerger implements Merger {
    constructor(private readonly pipeKeys: string[]) { }

    async merge(sorts: Record<string, string[]>): Promise<string[]> {
        // a wrong key must not silently exclude nothing
        const unknown = this.pipeKeys.filter(pipeKey => !Object.hasOwn(sorts, pipeKey))
        if (unknown.length > 0) {
            throw new Error(`exclude: no pipe named "${unknown.join('", "')}". Available: ${Object.keys(sorts).join(", ")}`)
        }
        const excluded = new Set(this.pipeKeys.flatMap(pipeKey => sorts[pipeKey]!))

        // with several other pipes: one list after another, in the order of the keys
        const kept = Object.entries(sorts)
            .filter(([pipeKey]) => !this.pipeKeys.includes(pipeKey))
            .flatMap(([, ids]) => ids)
        return [...new Set(kept)].filter(id => !excluded.has(id))
    }

    static getMergerGenerator(): MergerGenerator<ExcludeParams> {
        return new MergerGenerator({
            identifier: "exclude",
            description: `
                Removes the anchors found by some pipes from the results of the others.
                Does not re-rank: the other pipes are listed one after another.
            `,
            samples: [
                { description: "Remove what the pipe named second found.", params: { pipeKeys: ["second"] } },
                { description: "Remove what two pipes found.", params: { pipeKeys: ["second", "third"] } },
            ],
            availableProps: z.strictObject({
                pipeKeys: z.array(z.string().min(1)).min(1).describe("The names of the pipes whose anchors are removed."),
            }),
            generateMerger: params => new ExcludeMerger(params.pipeKeys),
        })
    }
}
