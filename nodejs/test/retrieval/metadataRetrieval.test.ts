import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { MetadataAnchorRepo } from "../../src/contracts/repository.js"
import { MetadataRetrieval } from "../../src/retrieval/metadataRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

function setup(found: string[]) {
    const search = recorder(found)
    const generator = new MetadataRetrieval({ listByKeyValues: search.fn } as unknown as MetadataAnchorRepo).getStepGenerator()
    return { generator, calls: search.calls }
}

const tuples = [{ key: "region", value: "europe" }, { key: "aspect" }]

describe("MetadataRetrieval", () => {
    test("is registered as \"metadata\"", () => {
        assert.equal(setup([]).generator.identifier, "metadata")
    })

    test("basedOnPrevious true: keeps the previous order and drops anchors that do not match", async () => {
        const { generator, calls } = setup(["1", "3"])
        const result = await build(generator, { metadataTuples: tuples, type: "OR", basedOnPrevious: true }).run(["3", "2", "1"])

        assert.deepEqual(calls, [[tuples, "OR", ["3", "2", "1"]]])
        assert.deepEqual(ids(result), ["3", "1"])
    })

    test("basedOnPrevious false: keeps the repository's order and sends no whitelist", async () => {
        const { generator, calls } = setup(["2", "1"])
        const result = await build(generator, { metadataTuples: tuples, basedOnPrevious: false }).run(["1", "2"])

        assert.deepEqual(calls, [[tuples, "AND"]])
        assert.deepEqual(ids(result), ["2", "1"])
    })

    test("defaults type to \"AND\"", () => {
        const step = build(setup([]).generator, { metadataTuples: tuples, basedOnPrevious: false })
        assert.equal(step.params.type, "AND")
    })

    test("rejects invalid params", () => {
        const { availableProps } = setup([]).generator
        const valid = { metadataTuples: tuples, basedOnPrevious: false }
        for (const params of [
            { ...valid, metadataTuples: [] },
            { ...valid, metadataTuples: [{ key: "" }] },
            { ...valid, metadataTuples: [{ key: "k", other: 1 }] },
            { ...valid, type: "XOR" },
            { ...valid, other: 1 },
        ]) {
            assert.equal(availableProps.safeParse(params).success, false, JSON.stringify(params))
        }
    })
})
