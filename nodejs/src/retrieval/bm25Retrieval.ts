import { z } from "zod"
import type { BM25AnchorRepo, BM25Stats } from "../contracts/repository.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { AND_OR, BM25Map } from "../models/anchor.js"
import { andOr, basedOnPrevious, topK } from "./params.js"

export type BM25RetrievalParams = {
    keywords: string[]
    type: AND_OR
    topK: number
    basedOnPrevious: boolean
}

// the usual BM25 constants
const K1 = 1.2
const B = 0.75

function score(terms: string[], frequencies: BM25Map, stats: BM25Stats): number {
    // the length of an anchor is taken as the sum of its keyword frequencies
    const length = Object.values(frequencies).reduce((sum, n) => sum + n, 0)
    const relativeLength = length / (stats.avgLength || 1)

    return terms.reduce((total, term) => {
        const tf = Object.hasOwn(frequencies, term) ? frequencies[term]! : 0
        const df = Object.hasOwn(stats.docFreq, term) ? stats.docFreq[term]! : 0
        const idf = Math.log(1 + (stats.totalChunks - df + 0.5) / (df + 0.5))
        return total + idf * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * relativeLength))
    }, 0)
}

export class BM25Retrieval {
    constructor(private readonly br: BM25AnchorRepo) { }

    getStepGenerator(): StepGenerator<BM25RetrievalParams> {
        return new StepGenerator({
            identifier: "bm25",
            description: `
                Keyword search ranked by BM25.
                Good on exact names and codes, misses synonyms.
            `,
            samples: [
                { description: "Search everything for any of two keywords.", params: { keywords: ["atrial", "fibrillation"], type: "OR", basedOnPrevious: false } },
                { description: "Search within the previous results, needing both keywords.", params: { keywords: ["warfarin", "dosage"], type: "AND", topK: 5, basedOnPrevious: true } },
            ],
            availableProps: z.strictObject({
                keywords: z.array(z.string().min(1)).min(1).describe("The words to search for."),
                type: andOr("OR"),
                topK: topK(10),
                basedOnPrevious,
            }),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    if (params.basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }

                    const terms = [...new Set(params.keywords)]
                    const whitelist = params.basedOnPrevious ? previousAnchorIds : undefined
                    const [found, stats] = await Promise.all([
                        this.br.listByKeywords(terms, params.type, whitelist),
                        this.br.getStats(terms),
                    ])

                    return found
                        .map(anchor => ({ anchor, score: score(terms, anchor.structure.keywords, stats) }))
                        .sort((a, b) => b.score - a.score)
                        .slice(0, params.topK)
                        .map(x => x.anchor)
                },
            }),
        })
    }
}
