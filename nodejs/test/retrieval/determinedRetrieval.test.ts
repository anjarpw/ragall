import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { SourceAnchorRepo, VectorAnchorRepo } from "../../src/contracts/repository.js"
import { Pipe } from "../../src/libraries/pipe/pipe.js"
import { DeterminedRetrieval } from "../../src/retrieval/determinedRetrieval.js"
import { VectorRetrieval } from "../../src/retrieval/vectorRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

function setup(found: string[]) {
    const withoutSource = recorder(found)
    const withSource = recorder(found, { source: "text" })
    const repo = { list: withSource.fn, listWithoutSource: withoutSource.fn }
    const generator = new DeterminedRetrieval(repo as unknown as SourceAnchorRepo).getStepGenerator()
    return { generator, calls: withoutSource.calls, withSourceCalls: withSource.calls }
}

describe("DeterminedRetrieval", () => {
    test("is registered as \"determined\"", () => {
        assert.equal(setup([]).generator.identifier, "determined")
    })

    test("returns the given anchors in the given order, ignoring the previous step", async () => {
        // the repository answers in another order
        const { generator, calls } = setup(["5", "1", "3", "2"])
        const result = await build(generator, { list: ["1", "2", "3", "5"] }).run(["9"])

        assert.deepEqual(calls, [[["1", "2", "3", "5"]]])
        assert.deepEqual(ids(result), ["1", "2", "3", "5"])
    })

    test("records the retrieval as determined, keeping the anchor's data", async () => {
        const { generator } = setup(["1"])
        const [first] = await build(generator, { list: ["1"] }).run([])

        assert.deepEqual(first!.retrieval, { method: "determined" })
        assert.equal(first!.sourceKey, "source-1")
    })

    test("loads the anchors without their source", async () => {
        const { generator, calls, withSourceCalls } = setup(["1"])
        const [first] = await build(generator, { list: ["1"] }).run([])

        assert.equal(calls.length, 1)
        assert.equal(withSourceCalls.length, 0)
        assert.deepEqual(first!.structure, {})
    })

    test("leaves out ids that do not exist, and repeated ids", async () => {
        const { generator, calls } = setup(["1", "3"])
        const result = await build(generator, { list: ["3", "2", "1", "3"] }).run([])

        assert.deepEqual(calls, [[["3", "2", "1"]]])
        assert.deepEqual(ids(result), ["3", "1"])
    })

    test("lets the next step search only through those anchors", async () => {
        const search = recorder(["2"])
        const vector = new VectorRetrieval({ list: search.fn } as unknown as VectorAnchorRepo).getStepGenerator()
        const pipe = new Pipe(
            build(setup(["1", "2", "3"]).generator, { list: ["1", "2", "3"] }),
            build(vector, { query: "q", basedOnPrevious: true }),
        )

        assert.deepEqual((await pipe.run()).anchorIds, ["2"])
        assert.deepEqual(search.calls[0]![4], ["1", "2", "3"])
    })

    test("rejects invalid params", () => {
        const { availableProps } = setup([]).generator
        for (const params of [{}, { list: [] }, { list: [""] }, { list: [1, 2] }, { list: ["1"], other: 1 }]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
