import assert from "node:assert/strict"
import { setTimeout } from "node:timers/promises"
import { describe, test } from "node:test"
import type { GraphAnchorRepo } from "../../src/contracts/repository.js"
import { GraphRetrieval } from "../../src/retrieval/graphRetrieval.js"
import { anchor, build, ids, recorder } from "../helpers.js"

function setup() {
    const description = recorder(["1", "2"])
    const tag = recorder(["3"])
    const neighborCalls: string[] = []
    const transverseCalls: unknown[][] = []
    const repo = {
        listByVertexDescription: description.fn,
        listByVertexTag: tag.fn,
        getItselfAndItsNeighbors: async (anchorId: string) => {
            neighborCalls.push(anchorId)
            // the first anchor answers last, to check that the order does not depend on timing
            await setTimeout(anchorId === "1" ? 20 : 0)
            return anchorId === "unknown" ? [] : [anchor(anchorId), anchor(`${anchorId}-neighbor`)]
        },
        transverse: async (...args: unknown[]) => {
            transverseCalls.push(args)
            return [anchor(`${args[0]}-far`)]
        },
    }
    const [byDescription, byTag, neighbors, transverse] = new GraphRetrieval(repo as unknown as GraphAnchorRepo).getStepGenerators()
    return { byDescription: byDescription!, byTag: byTag!, neighbors: neighbors!, transverse: transverse!, description, tag, neighborCalls, transverseCalls }
}

describe("GraphRetrieval", () => {
    test("gives four step generators", () => {
        const { byDescription, byTag, neighbors, transverse } = setup()
        assert.deepEqual(
            [byDescription.identifier, byTag.identifier, neighbors.identifier, transverse.identifier],
            ["graph:description", "graph:tag", "graph:neighbors", "graph:transverse"],
        )
    })

    describe("graph:description", () => {
        test("passes query, threshold, topK and method to the repository", async () => {
            const { byDescription, description } = setup()
            const result = await build(byDescription, { query: "q", threshold: 0.2, topK: 4, basedOnPrevious: false }).run([])

            assert.deepEqual(description.calls, [["q", 0.2, 4, "COMPUTE", undefined]])
            assert.deepEqual(ids(result), ["1", "2"])
        })

        test("defaults threshold to 0, topK to 10 and method to \"COMPUTE\"", () => {
            const step = build(setup().byDescription, { query: "q", basedOnPrevious: false })
            assert.deepEqual(step.params, { query: "q", threshold: 0, topK: 10, method: "COMPUTE", basedOnPrevious: false })
        })

        test("passes the method asked for", async () => {
            const { byDescription, description } = setup()
            await build(byDescription, { query: "q", method: "HNSW", basedOnPrevious: false }).run([])
            assert.equal(description.calls[0]![3], "HNSW")
        })

        test("rejects invalid params", () => {
            const { availableProps } = setup().byDescription
            assert.equal(availableProps.safeParse({ query: "", basedOnPrevious: false }).success, false)
            assert.equal(availableProps.safeParse({ query: "q", threshold: 2, basedOnPrevious: false }).success, false)
        })
    })

    describe("graph:tag", () => {
        test("passes tags and type to the repository", async () => {
            const { byTag, tag } = setup()
            const result = await build(byTag, { tags: ["a", "b"], type: "AND", basedOnPrevious: false }).run([])

            assert.deepEqual(tag.calls, [[["a", "b"], "AND", undefined]])
            assert.deepEqual(ids(result), ["3"])
        })

        test("defaults type to \"OR\"", () => {
            assert.equal(build(setup().byTag, { tags: ["a"], basedOnPrevious: false }).params.type, "OR")
        })

        test("rejects invalid params", () => {
            const { availableProps } = setup().byTag
            assert.equal(availableProps.safeParse({ tags: [], basedOnPrevious: false }).success, false)
            assert.equal(availableProps.safeParse({ tags: [""], basedOnPrevious: false }).success, false)
        })
    })

    describe("graph:neighbors", () => {
        test("expands each previous anchor, in the previous order", async () => {
            const { neighbors, neighborCalls } = setup()
            const result = await build(neighbors, {}).run(["1", "2"])

            assert.deepEqual(neighborCalls, ["1", "2"])
            assert.deepEqual(ids(result), ["1", "1-neighbor", "2", "2-neighbor"])
        })

        test("returns nothing, without calling the repository, when there are no previous anchors", async () => {
            const { neighbors, neighborCalls } = setup()
            assert.deepEqual(await build(neighbors, {}).run([]), [])
            assert.deepEqual(neighborCalls, [])
        })

        test("takes no params", () => {
            assert.equal(setup().neighbors.availableProps.safeParse({ depth: 2 }).success, false)
        })
    })

    describe("graph:transverse", () => {
        test("expands each previous anchor to itself and what it leads to, in the previous order", async () => {
            const { transverse, transverseCalls } = setup()
            const result = await build(transverse, { topK: 3, maxDepth: 4, threshold: 0.5 }).run(["1", "2"])

            assert.deepEqual(ids(result), ["1", "1-far", "2", "2-far"])
            assert.deepEqual(transverseCalls.sort(), [["1", 3, 4, 0.5], ["2", 3, 4, 0.5]])
        })

        test("defaults topK to 10, maxDepth to 10 and threshold to 0", () => {
            assert.deepEqual(build(setup().transverse, {}).params, { topK: 10, maxDepth: 10, threshold: 0 })
        })

        test("leaves out anchors that do not exist, and returns nothing without previous anchors", async () => {
            const { transverse, transverseCalls } = setup()
            assert.deepEqual(await build(transverse, {}).run(["unknown"]), [])
            assert.deepEqual(await build(transverse, {}).run([]), [])
            assert.deepEqual(transverseCalls, [])
        })

        test("rejects invalid params", () => {
            const { availableProps } = setup().transverse
            for (const params of [{ topK: 0 }, { maxDepth: 0 }, { maxDepth: 11 }, { threshold: 2 }, { threshold: -0.1 }, { mode: "BFS" }]) {
                assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
            }
        })
    })
})
