import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Pipe, traced } from "../../../src/libraries/pipe/index.js"
import { Merge } from "../../../src/retrieval/merge.js"
import { StepCatalog } from "../../../src/libraries/pipe/pipe.js"
import { RRFMerger } from "../../../src/merger/index.js"
import { fakeStep, serializedStep } from "../../helpers.js"

function catalogOf() {
    const catalog = StepCatalog.create()
    catalog.register("StepGenerator", fakeStep("a", ["1", "2"]).generator)
    catalog.register("StepGenerator", fakeStep("b", ["2"]).generator)
    catalog.register("StepGenerator", new Merge(catalog).getStepGenerator())
    catalog.register("MergerGenerator", RRFMerger.getMergerGenerator())
    return catalog
}
const merged = serializedStep("merge", { pipes: { one: [serializedStep("a")], two: [serializedStep("a"), serializedStep("b")] }, merger: serializedStep("rrf") })

describe("traced", () => {
    it("tells how long each step took and what it found, also inside merge", async () => {
        const pipe = new Pipe(...catalogOf().parseSteps([merged, serializedStep("b")]))
        const { result, steps } = await traced(() => pipe.run())

        assert.deepEqual(result.anchorIds, ["2"])
        assert.deepEqual(steps.map(({ identifier, found }) => [identifier, found]), [["merge", 2], ["b", 1]])
        assert.deepEqual(steps[0]!.steps!.map(({ pipe, identifier, found }) => `${pipe} ${identifier} ${found}`).sort(), ["one a 2", "two a 2", "two b 1"])
        assert.ok(steps[1]!.startedAfter >= steps[0]!.startedAfter + steps[0]!.milliseconds - 0.2)
    })

    it("keeps runs at the same time apart, and records nothing when it is not asked", async () => {
        const pipe = new Pipe(...catalogOf().parseSteps([merged]))
        const [first, , second] = await Promise.all([traced(() => pipe.run()), pipe.run(), traced(() => pipe.run())])
        assert.deepEqual([first.steps.length, second.steps.length], [1, 1])
        assert.equal(first.steps[0]!.steps!.length, 3)
    })
})
