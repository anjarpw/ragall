import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { VectorAnchorRepo } from "../../src/contracts/repository.js"
import { VectorRetrieval } from "../../src/retrieval/vectorRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

function setup(found: string[]) {
    const search = recorder(found)
    const generator = new VectorRetrieval({ list: search.fn } as unknown as VectorAnchorRepo).getStepGenerator()
    return { generator, calls: search.calls }
}

describe("VectorRetrieval", () => {
    test("is registered as \"vector\"", () => {
        assert.equal(setup([]).generator.identifier, "vector")
    })

    test("passes query, threshold, topK and method to the repository, and keeps its order", async () => {
        const { generator, calls } = setup(["3", "1", "2"])
        const result = await build(generator, { query: "q", threshold: 0.5, topK: 3, basedOnPrevious: false }).run([])

        assert.deepEqual(calls, [["q", 0.5, 3, "HNSW", undefined]])
        assert.deepEqual(ids(result), ["3", "1", "2"])
    })

    test("defaults threshold to 0, topK to 10 and method to \"HNSW\"", () => {
        const step = build(setup([]).generator, { query: "q", basedOnPrevious: false })
        assert.deepEqual(step.params, { query: "q", threshold: 0, topK: 10, method: "HNSW", basedOnPrevious: false })
    })

    test("passes the method asked for", async () => {
        const { generator, calls } = setup([])
        await build(generator, { query: "q", method: "COMPUTE", basedOnPrevious: false }).run([])
        assert.equal(calls[0]![3], "COMPUTE")
    })

    test("rejects invalid params", () => {
        const { availableProps } = setup([]).generator
        const valid = { query: "q", basedOnPrevious: false }
        for (const params of [
            { ...valid, query: "" },
            { ...valid, threshold: 1.5 },
            { ...valid, threshold: -1.5 },
            { ...valid, topK: 0 },
            { ...valid, topK: 1.5 },
            { ...valid, method: "exact" },
            { ...valid, other: 1 },
        ]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
