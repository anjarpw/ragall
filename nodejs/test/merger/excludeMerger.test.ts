import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { ExcludeMerger } from "../../src/merger/excludeMerger.js"

const sorts = { keep: ["1", "2", "3"], also: ["3", "4", "5"], drop: ["2"], old: ["4"] }

describe("ExcludeMerger", () => {
    test("removes the anchors found by the excluded pipe", async () => {
        assert.deepEqual(await new ExcludeMerger(["drop"]).merge({ keep: ["1", "2", "3"], drop: ["2"] }), ["1", "3"])
    })

    test("removes the anchors found by any of several excluded pipes", async () => {
        assert.deepEqual(await new ExcludeMerger(["drop", "old"]).merge(sorts), ["1", "3", "5"])
    })

    test("lists the other pipes one after another, in key order, without duplicates", async () => {
        assert.deepEqual(await new ExcludeMerger(["drop"]).merge(sorts), ["1", "3", "4", "5"])
    })

    test("returns nothing when every pipe is excluded", async () => {
        assert.deepEqual(await new ExcludeMerger(["keep", "drop"]).merge({ keep: ["1"], drop: ["2"] }), [])
    })

    test("fails on pipe names that do not exist, naming them and the available ones", async () => {
        await assert.rejects(
            new ExcludeMerger(["drop", "typo", "nope"]).merge(sorts),
            { message: 'exclude: no pipe named "typo", "nope". Available: keep, also, drop, old' },
        )
    })

    describe("getMergerGenerator", () => {
        const generator = ExcludeMerger.getMergerGenerator()

        test("is registered as \"exclude\"", () => {
            assert.equal(generator.identifier, "exclude")
        })

        test("builds a merger excluding the given pipes", async () => {
            const merger = generator.generateMerger(generator.availableProps.parse({ pipeKeys: ["drop", "old"] }))
            assert.deepEqual(await merger.merge(sorts), ["1", "3", "5"])
        })

        test("needs at least one pipe name, and rejects the old pipeKey param", () => {
            for (const params of [{ pipeKeys: [] }, { pipeKeys: [""] }, { pipeKey: "drop" }, {}]) {
                assert.equal(generator.availableProps.safeParse(params).success, false, JSON.stringify(params))
            }
        })
    })
})
