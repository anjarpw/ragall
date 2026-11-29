import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { SourceAnchorRepo } from "../../src/contracts/repository.js"
import { SourceRetrieval } from "../../src/retrieval/sourceRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

function setup(found: string[]) {
    const list = recorder(found)
    const generator = new SourceRetrieval({ list: list.fn } as unknown as SourceAnchorRepo).getStepGenerator()
    return { generator, calls: list.calls }
}

describe("SourceRetrieval", () => {
    test("is registered as \"source\"", () => {
        assert.equal(setup([]).generator.identifier, "source")
    })

    test("loads the previous anchors in the previous order, dropping those not found", async () => {
        // the repository answers in another order, and does not know "2"
        const { generator, calls } = setup(["1", "3"])
        const result = await build(generator, {}).run(["3", "2", "1"])

        assert.deepEqual(calls, [[["3", "2", "1"]]])
        assert.deepEqual(ids(result), ["3", "1"])
    })

    test("returns nothing, without calling the repository, when there are no previous anchors", async () => {
        const { generator, calls } = setup(["1"])
        assert.deepEqual(await build(generator, {}).run([]), [])
        assert.equal(calls.length, 0)
    })

    test("takes no params", () => {
        assert.equal(setup([]).generator.availableProps.safeParse({ anything: 1 }).success, false)
    })
})
