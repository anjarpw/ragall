import assert from "node:assert/strict"
import { beforeEach, describe, test } from "node:test"
import { z } from "zod"
import { MergerGenerator, StepGenerator } from "../../../src/libraries/generator/generator.js"
import { Pipe, StepCatalog } from "../../../src/libraries/pipe/pipe.js"
import { anchor, build, fakeStep, ids, resetCatalog, serializedStep } from "../../helpers.js"

function numberStep(): StepGenerator<{ n: number }> {
    return new StepGenerator({
        identifier: "num",
        description: "takes a number",
        availableProps: z.strictObject({ n: z.number().default(3) }),
        generatePipeStep: params => ({ params, run: async () => [anchor(String(params.n))] }),
    })
}

function fakeMerger(identifier = "m"): MergerGenerator<{ k: number }> {
    return new MergerGenerator({
        identifier,
        description: `merger ${identifier}`,
        availableProps: z.strictObject({ k: z.number().positive().default(60) }),
        generateMerger: () => ({ merge: async sorts => Object.values(sorts).flat() }),
    })
}

describe("StepCatalog", () => {
    let catalog: StepCatalog
    beforeEach(() => {
        catalog = resetCatalog()
    })

    test("instance() always returns the same catalog", () => {
        assert.equal(StepCatalog.instance(), catalog)
        assert.equal(StepCatalog.instance(), StepCatalog.instance())
    })

    describe("register", () => {
        test("finds steps by identifier and lists them in registration order", () => {
            const a = fakeStep("a", []).generator
            const b = fakeStep("b", []).generator
            catalog.register("StepGenerator", a)
            catalog.register("StepGenerator", b)

            assert.equal(catalog.get("a"), a)
            assert.equal(catalog.get("missing"), undefined)
            assert.deepEqual(catalog.list(), [a, b])
        })

        test("finds mergers by identifier and lists them in registration order", () => {
            const m1 = fakeMerger("m1")
            const m2 = fakeMerger("m2")
            catalog.register("MergerGenerator", m1)
            catalog.register("MergerGenerator", m2)

            assert.equal(catalog.getMerger("m2"), m2)
            assert.equal(catalog.getMerger("missing"), undefined)
            assert.deepEqual(catalog.listMergers(), [m1, m2])
        })

        test("rejects a step identifier registered twice", () => {
            catalog.register("StepGenerator", fakeStep("a", []).generator)
            assert.throws(
                () => catalog.register("StepGenerator", fakeStep("a", []).generator),
                { message: 'step "a" is already registered' },
            )
        })

        test("rejects a merger identifier registered twice", () => {
            catalog.register("MergerGenerator", fakeMerger("m"))
            assert.throws(
                () => catalog.register("MergerGenerator", fakeMerger("m")),
                { message: 'merger "m" is already registered' },
            )
        })

        test("keeps steps and mergers apart, so they may share an identifier", () => {
            const step = fakeStep("same", []).generator
            const merger = fakeMerger("same")
            catalog.register("StepGenerator", step)
            catalog.register("MergerGenerator", merger)

            assert.equal(catalog.get("same"), step)
            assert.equal(catalog.getMerger("same"), merger)
            assert.deepEqual(catalog.list(), [step])
            assert.deepEqual(catalog.listMergers(), [merger])
        })

        test("does not mistake prototype names for registered ones", () => {
            assert.equal(catalog.get("constructor"), undefined)
            assert.equal(catalog.getMerger("toString"), undefined)

            const step = fakeStep("constructor", []).generator
            catalog.register("StepGenerator", step)
            assert.equal(catalog.get("constructor"), step)
        })
    })

    describe("parseSteps", () => {
        test("validates params and fills in defaults", () => {
            catalog.register("StepGenerator", numberStep())
            const [step] = catalog.parseSteps([{ identifier: "num", description: "ignored", params: {} }])

            assert.deepEqual(step!.params, { n: 3 })
            assert.equal(step!.generatorRef.identifier, "num")
        })

        test("keeps the order of the serialized steps", () => {
            catalog.register("StepGenerator", fakeStep("a", []).generator)
            catalog.register("StepGenerator", fakeStep("b", []).generator)
            const steps = catalog.parseSteps([serializedStep("b"), serializedStep("a"), serializedStep("b")])

            assert.deepEqual(steps.map(s => s.generatorRef.identifier), ["b", "a", "b"])
        })

        test("returns no steps for an empty list", () => {
            assert.deepEqual(catalog.parseSteps([]), [])
        })

        test("names the available steps when the identifier is unknown", () => {
            catalog.register("StepGenerator", fakeStep("a", []).generator)
            catalog.register("StepGenerator", fakeStep("b", []).generator)
            assert.throws(
                () => catalog.parseSteps([serializedStep("nope")]),
                { message: 'unknown step "nope". Available: a, b' },
            )
        })

        test("reports invalid params with their path", () => {
            catalog.register("StepGenerator", numberStep())
            assert.throws(
                () => catalog.parseSteps([serializedStep("num", { n: "x" })]),
                /^Error: invalid params for "num": n: /,
            )
        })

        test("reports params that are not an object as \"params\"", () => {
            catalog.register("StepGenerator", numberStep())
            const missing = { identifier: "num", description: "", params: undefined as unknown as Record<string, unknown> }
            assert.throws(() => catalog.parseSteps([missing]), /invalid params for "num": params: /)
        })

        test("rejects params the step does not know", () => {
            catalog.register("StepGenerator", numberStep())
            assert.throws(() => catalog.parseSteps([serializedStep("num", { other: 1 })]), /invalid params for "num"/)
        })
    })

    describe("parseMerger", () => {
        test("builds the merger and serializes it with defaults filled in", async () => {
            const generator = fakeMerger()
            catalog.register("MergerGenerator", generator)
            const { tool, serialized } = catalog.parseMerger({ identifier: "m", description: "ignored", params: {} })

            assert.deepEqual(serialized, { identifier: "m", description: generator.getDescription(), params: { k: 60 } })
            assert.deepEqual(await tool.merge({ x: ["1"], y: ["2"] }), ["1", "2"])
        })

        test("names the available mergers when the identifier is unknown", () => {
            catalog.register("MergerGenerator", fakeMerger("m"))
            assert.throws(
                () => catalog.parseMerger({ identifier: "nope", description: "", params: {} }),
                { message: 'unknown merger "nope". Available: m' },
            )
        })

        test("reports invalid params with their path", () => {
            catalog.register("MergerGenerator", fakeMerger("m"))
            assert.throws(
                () => catalog.parseMerger({ identifier: "m", description: "", params: { k: -1 } }),
                /invalid params for "m": k: /,
            )
        })
    })

    describe("generateProceduralContext", () => {
        test("explains how a pipe works, then each registered step and merger, in registration order", () => {
            const a = fakeStep("a", []).generator
            const num = numberStep()
            const merger = fakeMerger("m")
            catalog.register("StepGenerator", a)
            catalog.register("StepGenerator", num)
            catalog.register("MergerGenerator", merger)

            const [guide, ...rest] = catalog.generateProceduralContext().split("\n\n## ")
            assert.match(guide!, /^# How to write a pipe\n/)
            assert.match(guide!, /basedOnPrevious true/)
            assert.deepEqual(rest, [
                `Steps\n\n${a.getDescription()}\n\n${num.getDescription()}`,
                `Mergers\n\n${merger.getDescription()}`,
            ])
        })

        test("gives the signature to call, taking SerializedStep[], under the given name", () => {
            assert.match(catalog.generateProceduralContext(), /\n {4}pipe\(steps: SerializedStep\[\]\)\n/)
            assert.match(catalog.generateProceduralContext("retrieve"), /\n {4}retrieve\(steps: SerializedStep\[\]\)\n/)
            assert.match(catalog.generateProceduralContext(), /type SerializedStep = \{\n.*identifier: string.*\n.*params: Record<string, unknown>/)
        })

        test("includes only what is registered", () => {
            catalog.register("StepGenerator", fakeStep("a", []).generator)
            const context = catalog.generateProceduralContext()

            assert.match(context, /Step "a"/)
            assert.doesNotMatch(context, /Step "num"|## Mergers/)
        })

        test("teaches to end with a step that loads the text, when there is one", () => {
            catalog.register("StepGenerator", fakeStep("a", []).generator)
            assert.doesNotMatch(catalog.generateProceduralContext(), /ALWAYS end/)

            for (const identifier of ["read", "judge"]) {
                catalog.register("StepGenerator", new StepGenerator({
                    identifier, description: "", loadsText: true, availableProps: z.object({}),
                    generatePipeStep: params => ({ params, run: async () => [] }),
                }))
            }
            assert.deepEqual(catalog.textSteps(), ["read", "judge"])
            assert.match(catalog.generateProceduralContext(), /\n- ALWAYS end the pipe with "read" or "judge": /)
        })

        test("says when no step is registered", () => {
            assert.match(catalog.generateProceduralContext(), /## Steps\n\nNone available\.$/)
        })
    })
})

describe("Pipe", () => {
    test("gives the initial ids to the first step, and each step's output to the next", async () => {
        const a = fakeStep("a", ["1", "2"])
        const b = fakeStep("b", previous => [...previous].reverse())
        const result = await new Pipe(build(a.generator, {}), build(b.generator, {})).run(["0"])

        assert.deepEqual(a.calls, [["0"]])
        assert.deepEqual(b.calls, [["1", "2"]])
        assert.deepEqual(result.anchorIds, ["2", "1"])
    })

    test("starts with no ids by default", async () => {
        const a = fakeStep("a", [])
        await new Pipe(build(a.generator, {})).run()
        assert.deepEqual(a.calls, [[]])
    })

    test("without steps, returns the initial ids and no history", async () => {
        const result = await new Pipe().run(["1"])
        assert.deepEqual(result.anchorIds, ["1"])
        assert.equal(Object.keys(result.chronologicalRetrievalMap).length, 0)
    })

    test("records every retrieval of an anchor, oldest first", async () => {
        const a = fakeStep("a", ["1"])
        const b = fakeStep("b", ["1", "2"])
        const { chronologicalRetrievalMap: history } = await new Pipe(build(a.generator, {}), build(b.generator, {})).run()

        assert.deepEqual(history["1"]!.map(x => x.retrieval.method), ["a", "b"])
        assert.deepEqual(history["2"]!.map(x => x.retrieval.method), ["b"])
    })

    test("drops duplicate ids, keeping the first position", async () => {
        const a = fakeStep("a", ["2", "1", "2"])
        const result = await new Pipe(build(a.generator, {})).run()

        assert.deepEqual(result.anchorIds, ["2", "1"])
        assert.equal(result.chronologicalRetrievalMap["2"]!.length, 2)
    })

    test("keeps running after a step returns nothing", async () => {
        const a = fakeStep("a", [])
        const b = fakeStep("b", ["9"])
        const result = await new Pipe(build(a.generator, {}), build(b.generator, {})).run(["1"])

        assert.deepEqual(b.calls, [[]])
        assert.deepEqual(result.anchorIds, ["9"])
    })

    test("gives each step a copy of the ids", async () => {
        const initial = ["0"]
        const a = fakeStep("a", previous => {
            previous.push("changed")
            return ["1"]
        })
        await new Pipe(build(a.generator, {})).run(initial)

        assert.deepEqual(initial, ["0"])
    })

    test("does not share history between runs", async () => {
        const pipe = new Pipe(build(fakeStep("a", ["1"]).generator, {}))
        await pipe.run()
        const second = await pipe.run()

        assert.equal(second.chronologicalRetrievalMap["1"]!.length, 1)
    })

    test("treats an anchorId such as \"constructor\" as a plain key", async () => {
        const result = await new Pipe(build(fakeStep("a", ["constructor"]).generator, {})).run()

        assert.deepEqual(ids(result.chronologicalRetrievalMap["constructor"]!), ["constructor"])
    })

    test("describe() lists each step, and parseSteps reads it back", () => {
        const catalog = resetCatalog()
        const num = numberStep()
        const a = fakeStep("a", []).generator
        catalog.register("StepGenerator", num)
        catalog.register("StepGenerator", a)
        const pipe = new Pipe(...catalog.parseSteps([serializedStep("num", { n: 5 }), serializedStep("a")]))

        const described = pipe.describe()
        assert.deepEqual(described, [
            { identifier: "num", description: num.getDescription(), params: { n: 5 } },
            { identifier: "a", description: a.getDescription(), params: {} },
        ])

        const json = JSON.stringify(described)
        assert.equal(JSON.stringify(new Pipe(...catalog.parseSteps(JSON.parse(json))).describe()), json)
    })
})
