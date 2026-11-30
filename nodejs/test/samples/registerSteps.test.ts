import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Queryable } from "../../src/repo/postgres/db.js"
import { registerSteps } from "../../src/samples/registerSteps.js"
import { resetCatalog } from "../helpers.js"

/** Nothing here runs a step, so the database is never asked. */
const noDatabase: Queryable = { query: async () => { throw new Error("not expected") } }

function registered() {
    resetCatalog()
    return registerSteps(noDatabase, "unused")
}

describe("the samples of the registered steps and mergers", () => {
    it("are all there, valid, and shown in the descriptions", () => {
        const catalog = registered()

        for (const generator of catalog.list()) {
            const sample = generator.sample
            assert.ok(sample, generator.identifier)
            catalog.parseSteps([{ ...sample, description: "" }])
            assert.ok(generator.getDescription().includes(`Example: ${JSON.stringify(sample)}`), generator.identifier)
        }
        for (const generator of catalog.listMergers()) {
            const sample = generator.sample
            assert.ok(sample, generator.identifier)
            catalog.parseMerger({ ...sample, description: "" })
        }
    })

    it("make the guide's example: a search, then a rerank", () => {
        const catalog = registered()

        const guide = catalog.generateProceduralContext()

        const example = JSON.parse(guide.match(/For example, steps:\n\n(\[\n[\s\S]*?\n\])/)![1]!)
        assert.deepEqual(example.map((x: { identifier: string }) => x.identifier), ["vector", "rerank"])
    })

    it("name only what is registered", () => {
        const merge = registered().get("merge")!
        const alone = resetCatalog()
        alone.register("StepGenerator", merge)

        // no searches and no mergers to build an example from
        assert.equal(merge.sample, undefined)
        assert.doesNotMatch(alone.generateProceduralContext(), /Example:|"vector"/)
    })
})
