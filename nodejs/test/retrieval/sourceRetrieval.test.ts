import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { SourceAnchorRepo } from "../../src/contracts/repository.js"
import { SourceRetrieval } from "../../src/retrieval/sourceRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

function setup(found: string[]) {
    const withSource = recorder(found, { source: "text" })
    const withoutSource = recorder(found)
    const repo = { list: withSource.fn, listWithoutSource: withoutSource.fn }
    const generator = new SourceRetrieval(repo as unknown as SourceAnchorRepo).getStepGenerator()
    return { generator, withSource: withSource.calls, withoutSource: withoutSource.calls }
}

describe("SourceRetrieval", () => {
    test("is registered as \"source\"", () => {
        assert.equal(setup([]).generator.identifier, "source")
    })

    test("includeSource true: loads the anchors with their source", async () => {
        const { generator, withSource, withoutSource } = setup(["1"])
        const [first] = await build(generator, { includeSource: true }).run(["1"])

        assert.deepEqual(withSource, [[["1"]]])
        assert.equal(withoutSource.length, 0)
        assert.deepEqual(first!.structure, { source: "text" })
    })

    test("includeSource false: loads the anchors without their source", async () => {
        const { generator, withSource, withoutSource } = setup(["1"])
        const [first] = await build(generator, { includeSource: false }).run(["1"])

        assert.deepEqual(withoutSource, [[["1"]]])
        assert.equal(withSource.length, 0)
        assert.deepEqual(first!.structure, {})
    })

    for (const includeSource of [true, false]) {
        test(`includeSource ${includeSource}: keeps the previous order, dropping anchors not found`, async () => {
            // the repository answers in another order, and does not know "2"
            const { generator } = setup(["1", "3"])
            const result = await build(generator, { includeSource }).run(["3", "2", "1"])

            assert.deepEqual(ids(result), ["3", "1"])
        })

        test(`includeSource ${includeSource}: returns nothing, without calling the repository, when there are no previous anchors`, async () => {
            const { generator, withSource, withoutSource } = setup(["1"])

            assert.deepEqual(await build(generator, { includeSource }).run([]), [])
            assert.equal(withSource.length + withoutSource.length, 0)
        })
    }

    test("requires includeSource, and rejects other params", () => {
        const { availableProps } = setup([]).generator
        for (const params of [{}, { includeSource: "yes" }, { includeSource: true, anything: 1 }]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
