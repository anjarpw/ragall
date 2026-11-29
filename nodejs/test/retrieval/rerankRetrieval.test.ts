import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { SourceAnchorRepo } from "../../src/contracts/repository.js"
import type { Reranker } from "../../src/contracts/reranker.js"
import { RerankRetrieval } from "../../src/retrieval/rerankRetrieval.js"
import { anchor, build, ids, range } from "../helpers.js"

/** ranks: key is anchorId, value is the rank the reranker gives it. */
function setup(ranks: Record<string, number>) {
    const listCalls: string[][] = []
    const rerankCalls: [string, string[]][] = []
    const sr = {
        list: async (anchorIds: string[]) => {
            listCalls.push(anchorIds)
            return anchorIds.map(id => anchor(id, { method: "anchorId" }, { source: `text of ${id}` }))
        },
    }
    const reranker: Reranker = {
        rerank: async (query, items) => {
            rerankCalls.push([query, ids(items)])
            return items.map(item => ({ ...item, retrieval: { method: "rerank", query, rank: ranks[item.anchorId] ?? 0 } }))
        },
    }
    const generator = new RerankRetrieval(reranker, sr as unknown as SourceAnchorRepo).getStepGenerator()
    return { generator, listCalls, rerankCalls }
}

const ranks = { "1": 0.1, "2": 0.9, "3": 0.5 }

describe("RerankRetrieval", () => {
    test("is registered as \"rerank\"", () => {
        assert.equal(setup({}).generator.identifier, "rerank")
    })

    test("reranks the sources of the previous anchors, best first", async () => {
        const { generator, listCalls, rerankCalls } = setup(ranks)
        const result = await build(generator, { query: "q" }).run(["1", "2", "3"])

        assert.deepEqual(listCalls, [["1", "2", "3"]])
        assert.deepEqual(rerankCalls, [["q", ["1", "2", "3"]]])
        assert.deepEqual(ids(result), ["2", "3", "1"])
    })

    test("drops anchors ranked below minRank, keeping those equal to it", async () => {
        const { generator } = setup(ranks)
        const result = await build(generator, { query: "q", minRank: 0.5 }).run(["1", "2", "3"])

        assert.deepEqual(ids(result), ["2", "3"])
    })

    test("keeps topK, 5 by default", async () => {
        const { generator } = setup({})
        assert.equal((await build(generator, { query: "q" }).run(range(7))).length, 5)
        assert.equal((await build(generator, { query: "q", topK: 2 }).run(range(7))).length, 2)
    })

    test("returns nothing, without calling anything, when there are no previous anchors", async () => {
        const { generator, listCalls, rerankCalls } = setup(ranks)
        assert.deepEqual(await build(generator, { query: "q" }).run([]), [])
        assert.equal(listCalls.length + rerankCalls.length, 0)
    })

    test("defaults minRank to -1 and topK to 5", () => {
        assert.deepEqual(build(setup({}).generator, { query: "q" }).params, { query: "q", minRank: -1, topK: 5 })
    })

    test("rejects invalid params", () => {
        const { availableProps } = setup({}).generator
        for (const params of [{ query: "" }, { query: "q", minRank: 2 }, { query: "q", topK: 0 }, { query: "q", other: 1 }]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
