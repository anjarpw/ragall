import assert from "node:assert/strict"
import { beforeEach, describe, test } from "node:test"
import type { SourceAnchorRepo } from "../../src/contracts/repository.js"
import { ExcludeMerger } from "../../src/merger/excludeMerger.js"
import { Pipe, type StepCatalog } from "../../src/libraries/pipe/pipe.js"
import { Exclude } from "../../src/retrieval/exclude.js"
import { SourceRetrieval } from "../../src/retrieval/sourceRetrieval.js"
import { anchor, fakeStep, ids, range, resetCatalog, serializedStep, type FakeStep } from "../helpers.js"

describe("Exclude", () => {
    let catalog: StepCatalog
    let x: FakeStep
    let y: FakeStep
    let sourceCalls: string[][]

    function register(options: { source?: boolean, merger?: boolean } = {}) {
        catalog = resetCatalog()
        x = fakeStep("x", ["2"])
        y = fakeStep("y", ["4", "99"])
        sourceCalls = []
        const load = async (anchorIds: string[]) => {
            sourceCalls.push(anchorIds)
            return anchorIds.map(id => anchor(id, { method: "anchorId" }))
        }
        // exclude only needs the ids, so it must not load the source
        const sr = {
            list: async () => assert.fail("exclude loaded the source"),
            listWithoutSource: load,
        }

        catalog.register("StepGenerator", x.generator)
        catalog.register("StepGenerator", y.generator)
        if (options.source ?? true) {
            catalog.register("StepGenerator", new SourceRetrieval(sr as unknown as SourceAnchorRepo).getStepGenerator())
        }
        if (options.merger ?? true) {
            catalog.register("MergerGenerator", ExcludeMerger.getMergerGenerator())
        }
        catalog.register("StepGenerator", new Exclude().getStepGenerator())
    }

    beforeEach(() => {
        register()
    })

    const excludeStep = (params: Record<string, unknown>) => catalog.parseSteps([serializedStep("exclude", params)])[0]!
    const xAndY = { pipes: [{ identifier: "x" }, { identifier: "y" }] }

    describe("run", () => {
        test("removes the anchors any pipe finds, keeping the order of the rest", async () => {
            const result = await excludeStep(xAndY).run(["5", "4", "3", "2", "1"])
            assert.deepEqual(ids(result), ["5", "3", "1"])
        })

        test("works after another step in a pipe", async () => {
            catalog.register("StepGenerator", fakeStep("first", range(5)).generator)
            const pipe = new Pipe(...catalog.parseSteps([serializedStep("first"), serializedStep("exclude", xAndY)]))

            assert.deepEqual((await pipe.run()).anchorIds, ["1", "3", "5"])
        })

        test("gives the previous ids to each exclusion pipe", async () => {
            await excludeStep(xAndY).run(["1", "2"])

            assert.deepEqual(x.calls, [["1", "2"]])
            assert.deepEqual(y.calls, [["1", "2"]])
        })

        test("does not cut the results at merge's default topK", async () => {
            const result = await excludeStep({ pipes: [{ identifier: "x" }] }).run(range(25))
            assert.equal(result.length, 24)
        })

        test("returns nothing, without searching, when there is nothing to remove from", async () => {
            assert.deepEqual(await excludeStep(xAndY).run([]), [])
            assert.equal(x.calls.length + y.calls.length + sourceCalls.length, 0)
        })

        test("takes the kept anchors from the source step, recorded under the pipe \"keep\"", async () => {
            const [first] = await excludeStep(xAndY).run(["1"])

            assert.deepEqual(first!.retrieval, {
                method: "merge",
                merger: "exclude",
                contributions: [{ pipeKey: "keep", rank: 1, retrieval: { method: "anchorId" } }],
            })
        })
    })

    describe("parsing", () => {
        test("describes its pipes with defaults filled in, and reads it back", () => {
            const pipe = new Pipe(excludeStep(xAndY))
            assert.deepEqual(pipe.describe()[0]!.params, {
                pipes: [
                    { identifier: "x", description: x.generator.getDescription(), params: {} },
                    { identifier: "y", description: y.generator.getDescription(), params: {} },
                ],
            })

            const json = JSON.stringify(pipe.describe())
            assert.equal(JSON.stringify(new Pipe(...catalog.parseSteps(JSON.parse(json))).describe()), json)
        })

        test("needs at least one pipe", () => {
            assert.throws(() => excludeStep({ pipes: [] }), /invalid params for "exclude": pipes: /)
        })

        test("fails on an unknown inner step", () => {
            assert.throws(() => excludeStep({ pipes: [{ identifier: "nope" }] }), /unknown step "nope"/)
        })

        test("needs the \"source\" step", () => {
            register({ source: false })
            assert.throws(() => excludeStep(xAndY), /unknown step "source"/)
        })

        test("needs the \"exclude\" merger", () => {
            register({ merger: false })
            assert.throws(() => excludeStep(xAndY), /unknown merger "exclude"/)
        })
    })
})
