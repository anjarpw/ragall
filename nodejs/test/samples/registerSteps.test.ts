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
            assert.ok(generator.samples.length >= 2, generator.identifier)
            for (const sample of generator.samples) {
                catalog.parseSteps([{ ...sample, description: "" }])
                const shown = ["pipe([", "  ...,", `  ${JSON.stringify(sample)},`, "  ...", "])"].join("\n")
                assert.ok(generator.getDescription().includes(shown), generator.identifier)
            }
        }
        for (const generator of catalog.listMergers()) {
            assert.ok(generator.samples.length >= 2, generator.identifier)
            for (const sample of generator.samples) {
                catalog.parseMerger({ ...sample, description: "" })
                assert.ok(generator.getDescription().includes(`merger = ${JSON.stringify(sample)}`), generator.identifier)
            }
        }
    })

    it("make the guide's example: a search, then a rerank", () => {
        const catalog = registered()

        const guide = catalog.generateProceduralContext()

        const example = JSON.parse(guide.match(/For example:\n\npipe\((\[\n[\s\S]*?\n\])\)/)![1]!)
        assert.deepEqual(example.map((x: { identifier: string }) => x.identifier), ["vector", "rerank"])
    })

    it("name only what is registered", () => {
        const merge = registered().get("merge")!
        const alone = resetCatalog()
        alone.register("StepGenerator", merge)

        // no searches and no mergers to build an example from
        assert.deepEqual(merge.samples, [])
        assert.doesNotMatch(alone.generateProceduralContext(), /Examples:|"vector"/)
    })
})
