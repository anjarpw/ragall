import assert from "node:assert/strict"
import { beforeEach, describe, test } from "node:test"
import { z } from "zod"
import { RRFMerger } from "../../src/merger/rrfMerger.js"
import type { RetrievedFusedAnchor } from "../../src/models/anchor.js"
import { MergerGenerator } from "../../src/libraries/generator/generator.js"
import { Pipe, type StepCatalog } from "../../src/libraries/pipe/pipe.js"
import { Merge } from "../../src/retrieval/merge.js"
import { fakeStep, ids, range, resetCatalog, serializedStep, type FakeStep } from "../helpers.js"

/** A merger that records what it is given and returns the given ids, or all of them in order. */
function spyMerger(identifier: string, output?: string[]) {
    const calls: Record<string, string[]>[] = []
    const generator = new MergerGenerator<Record<string, never>>({
        identifier,
        description: `spy ${identifier}`,
        availableProps: z.strictObject({}),
        generateMerger: () => ({
            merge: async sorts => {
                calls.push(sorts)
                return output ?? Object.values(sorts).flat()
            },
        }),
    })
    return { generator, calls }
}

describe("Merge", () => {
    let catalog: StepCatalog
    let a: FakeStep
    let b: FakeStep

    beforeEach(() => {
        catalog = resetCatalog()
        a = fakeStep("a", ["1", "2", "3"])
        b = fakeStep("b", ["3", "4"])
        catalog.register("StepGenerator", a.generator)
        catalog.register("StepGenerator", b.generator)
        catalog.register("StepGenerator", fakeStep("many", range(12)).generator)
        catalog.register("StepGenerator", new Merge().getStepGenerator())
        catalog.register("MergerGenerator", RRFMerger.getMergerGenerator())
    })

    const pipes = { x: [{ identifier: "a" }], y: [{ identifier: "b" }] }
    const rrf = { identifier: "rrf" }
    const mergeStep = (params: Record<string, unknown>) => catalog.parseSteps([serializedStep("merge", params)])[0]!

    describe("run", () => {
        test("gives the previous ids to every pipe", async () => {
            await mergeStep({ pipes, merger: rrf }).run(["7"])

            assert.deepEqual(a.calls, [["7"]])
            assert.deepEqual(b.calls, [["7"]])
        })

        test("merges the pipes' rankings with the chosen merger", async () => {
            // rrf: "3" is in both lists; "2" and "4" tie, and "2" was seen first
            const result = await mergeStep({ pipes, merger: rrf }).run([])
            assert.deepEqual(ids(result), ["3", "1", "2", "4"])
        })

        test("uses rrf when no merger is given", async () => {
            assert.deepEqual(await mergeStep({ pipes }).run([]), await mergeStep({ pipes, merger: rrf }).run([]))
        })

        test("gives the merger each pipe's ids, by pipeKey", async () => {
            const spy = spyMerger("spy")
            catalog.register("MergerGenerator", spy.generator)
            await mergeStep({ pipes, merger: { identifier: "spy" } }).run([])

            assert.deepEqual(spy.calls, [{ x: ["1", "2", "3"], y: ["3", "4"] }])
        })

        test("records the merger, and the rank and retrieval of each pipe that found the anchor", async () => {
            const result = await mergeStep({ pipes, merger: rrf }).run([])

            assert.deepEqual(result.find(x => x.anchorId === "3")!.retrieval, {
                method: "merge",
                merger: "rrf",
                contributions: [
                    { pipeKey: "x", rank: 3, retrieval: { method: "a" } },
                    { pipeKey: "y", rank: 1, retrieval: { method: "b" } },
                ],
            })
        })

        test("runs the steps of a pipe in order, and records the retrieval of its last step", async () => {
            const result = await mergeStep({
                pipes: { x: [{ identifier: "a" }, { identifier: "b" }], y: [{ identifier: "a" }] },
                merger: rrf,
            }).run([])

            // inside x, "b" received the output of "a"
            assert.deepEqual(b.calls, [["1", "2", "3"]])
            const fused = result.find(r => r.anchorId === "3") as RetrievedFusedAnchor
            const x = fused.retrieval.contributions.find(c => c.pipeKey === "x")!
            assert.deepEqual(x, { pipeKey: "x", rank: 1, retrieval: { method: "b" } })
        })

        test("drops ids the merger returns twice", async () => {
            catalog.register("MergerGenerator", spyMerger("spy").generator)
            const result = await mergeStep({ pipes, merger: { identifier: "spy" } }).run([])

            assert.deepEqual(ids(result), ["1", "2", "3", "4"])
        })

        test("keeps topK, 10 by default", async () => {
            const many = { x: [{ identifier: "many" }], y: [{ identifier: "a" }] }
            assert.equal((await mergeStep({ pipes: many, merger: rrf }).run([])).length, 10)
            assert.deepEqual(ids(await mergeStep({ pipes: many, merger: rrf, topK: 2 }).run([])), ["1", "2"])
        })

        test("fails when the merger returns an id that no pipe found", async () => {
            catalog.register("MergerGenerator", spyMerger("invent", ["99"]).generator)
            await assert.rejects(
                mergeStep({ pipes, merger: { identifier: "invent" } }).run([]),
                { message: 'merger "invent" returned anchor "99", which no pipe found' },
            )
        })
    })

    describe("parsing", () => {
        test("fails before anything runs on bad input", () => {
            for (const [params, error] of [
                [{ pipes: { x: pipes.x }, merger: rrf }, /needs at least two pipes$/],
                [{ pipes: { x: [...pipes.x, ...pipes.x] }, merger: rrf }, /two pipes, but "x" has all 2 steps.* side by side.*1": \[\{.*2": \[\{/],
                [{ pipes: { ...pipes, z: [] }, merger: rrf }, /pipes\.z: /],
                [{ pipes, merger: { identifier: "nope" } }, /unknown merger "nope"/],
                [{ pipes, merger: { identifier: "rrf", params: { k: -1 } } }, /invalid params for "rrf": k: /],
                [{ pipes: { ...pipes, z: [{ identifier: "nope" }] }, merger: rrf }, /unknown step "nope"/],
                [{ pipes, merger: rrf, topK: 0 }, /topK: /],
            ] as const) {
                assert.throws(() => mergeStep(params), error, JSON.stringify(params))
            }
            assert.equal(a.calls.length + b.calls.length, 0)
        })

        test("describes the inner steps and the merger with defaults filled in, and reads it back", () => {
            const pipe = new Pipe(mergeStep({ pipes, merger: rrf }))
            const [described] = pipe.describe()

            assert.deepEqual(described!.params, {
                pipes: {
                    x: [{ identifier: "a", description: a.generator.getDescription(), params: {} }],
                    y: [{ identifier: "b", description: b.generator.getDescription(), params: {} }],
                },
                merger: { identifier: "rrf", description: RRFMerger.getMergerGenerator().getDescription(), params: { k: 60 } },
                topK: 10,
            })

            const json = JSON.stringify(pipe.describe())
            assert.equal(JSON.stringify(new Pipe(...catalog.parseSteps(JSON.parse(json))).describe()), json)
        })
    })
})
