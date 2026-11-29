import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { RRFMerger } from "../../src/merger/rrfMerger.js"

describe("RRFMerger", () => {
    test("ranks an anchor found by several lists above one found by a single list", async () => {
        // "2": 1/62 + 1/61; "1": 1/61; "3": 1/62
        assert.deepEqual(await new RRFMerger(60).merge({ x: ["1", "2"], y: ["2", "3"] }), ["2", "1", "3"])
    })

    test("keeps the order of a single list", async () => {
        assert.deepEqual(await new RRFMerger(60).merge({ only: ["3", "1", "2"] }), ["3", "1", "2"])
    })

    test("breaks ties by the order in which anchors were first seen", async () => {
        assert.deepEqual(await new RRFMerger(60).merge({ x: ["a"], y: ["b"] }), ["a", "b"])
    })

    test("a smaller k gives more weight to top ranks", async () => {
        const sorts = { x: ["a", "b", "c"], y: ["d", "e", "c"] }
        // "c" is third in both lists: it wins when k is large, and loses to the top ranks when k is small
        assert.deepEqual(await new RRFMerger(60).merge(sorts), ["c", "a", "d", "b", "e"])
        assert.deepEqual(await new RRFMerger(0.5).merge(sorts), ["a", "d", "c", "b", "e"])
    })

    test("returns nothing for no lists or empty lists", async () => {
        assert.deepEqual(await new RRFMerger(60).merge({}), [])
        assert.deepEqual(await new RRFMerger(60).merge({ x: [], y: [] }), [])
    })

    describe("getMergerGenerator", () => {
        const generator = RRFMerger.getMergerGenerator()

        test("is registered as \"rrf\", with k defaulting to 60", () => {
            assert.equal(generator.identifier, "rrf")
            assert.deepEqual(generator.availableProps.parse({}), { k: 60 })
        })

        test("builds a merger with the given k", async () => {
            const merger = generator.generateMerger({ k: 0.5 })
            assert.deepEqual(await merger.merge({ x: ["a", "b", "c"], y: ["d", "e", "c"] }), ["a", "d", "c", "b", "e"])
        })

        test("rejects a k that is not positive, and unknown params", () => {
            for (const params of [{ k: 0 }, { k: -1 }, { k: "60" }, { other: 1 }]) {
                assert.equal(generator.availableProps.safeParse(params).success, false, JSON.stringify(params))
            }
        })
    })
})
