import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { BM25AnchorRepo, BM25Stats } from "../../src/contracts/repository.js"
import type { BM25Map } from "../../src/models/anchor.js"
import { BM25Retrieval } from "../../src/retrieval/bm25Retrieval.js"
import { anchor, build, ids } from "../helpers.js"

/** found: key is anchorId, value is its keyword frequencies. */
function setup(found: Record<string, BM25Map>, stats: BM25Stats) {
    const searchCalls: unknown[][] = []
    const statsCalls: unknown[][] = []
    const repo = {
        listByKeywords: async (...args: unknown[]) => {
            searchCalls.push(args)
            return Object.entries(found).map(([id, keywords]) => anchor(id, { method: "search:keywords" }, { keywords }))
        },
        getStats: async (...args: unknown[]) => {
            statsCalls.push(args)
            return stats
        },
    }
    const generator = new BM25Retrieval(repo as unknown as BM25AnchorRepo).getStepGenerator()
    return { generator, searchCalls, statsCalls }
}

const stats: BM25Stats = { totalChunks: 100, avgLength: 2, docFreq: { rare: 1, common: 90 } }

// all of length 2, so only the matched keywords make a difference
const found: Record<string, BM25Map> = {
    commonOnly: { common: 1, other: 1 },
    rareOnly: { rare: 1, other: 1 },
    both: { rare: 1, common: 1 },
}

describe("BM25Retrieval", () => {
    test("is registered as \"bm25\"", () => {
        assert.equal(setup({}, stats).generator.identifier, "bm25")
    })

    test("ranks anchors matching more, and rarer, keywords first", async () => {
        const { generator } = setup(found, stats)
        const result = await build(generator, { keywords: ["rare", "common"], basedOnPrevious: false }).run([])

        assert.deepEqual(ids(result), ["both", "rareOnly", "commonOnly"])
    })

    test("ranks a higher keyword frequency first, at equal length", async () => {
        const { generator } = setup({ once: { a: 1, other: 3 }, thrice: { a: 3, other: 1 } }, stats)
        const result = await build(generator, { keywords: ["a"], basedOnPrevious: false }).run([])

        assert.deepEqual(ids(result), ["thrice", "once"])
    })

    test("still scores when avgLength is 0", async () => {
        // with avgLength 0 used as is, every score would be 0 and the repo order would be kept
        const { generator } = setup({ once: { a: 1 }, thrice: { a: 3 } }, { totalChunks: 10, avgLength: 0, docFreq: {} })
        const result = await build(generator, { keywords: ["a"], basedOnPrevious: false }).run([])

        assert.deepEqual(ids(result), ["thrice", "once"])
    })

    test("keeps only the topK best", async () => {
        const { generator } = setup(found, stats)
        const result = await build(generator, { keywords: ["rare", "common"], topK: 2, basedOnPrevious: false }).run([])

        assert.deepEqual(ids(result), ["both", "rareOnly"])
    })

    test("sends each keyword once, to the search and to the stats", async () => {
        const { generator, searchCalls, statsCalls } = setup({}, stats)
        await build(generator, { keywords: ["a", "b", "a"], type: "AND", basedOnPrevious: true }).run(["1"])

        assert.deepEqual(searchCalls, [[["a", "b"], "AND", ["1"]]])
        assert.deepEqual(statsCalls, [[["a", "b"]]])
    })

    test("defaults type to \"OR\" and topK to 10", () => {
        const step = build(setup({}, stats).generator, { keywords: ["a"], basedOnPrevious: false })
        assert.deepEqual(step.params, { keywords: ["a"], type: "OR", topK: 10, basedOnPrevious: false })
    })

    test("rejects invalid params", () => {
        const { availableProps } = setup({}, stats).generator
        const valid = { keywords: ["a"], basedOnPrevious: false }
        for (const params of [
            { ...valid, keywords: [] },
            { ...valid, keywords: [""] },
            { ...valid, type: "XOR" },
            { ...valid, topK: 0 },
            { ...valid, other: 1 },
        ]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
