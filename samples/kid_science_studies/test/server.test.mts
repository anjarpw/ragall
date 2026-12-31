import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { StepCatalog } from "../../../nodejs/src/libraries/pipe/index.js"
import { registerStepsOver } from "../../../nodejs/src/samples/registerSteps.js"
import { fuse } from "../benchmark/metrics.mjs"
import { PRACTICE, problemsOf } from "../benchmark/composition.mjs"
import { QUESTIONS } from "../benchmark/questions.mjs"
import { readLessons } from "../lessons.mjs"
import { EXAMPLES } from "../server.mjs"

describe("the examples in the server's instructions", () => {
    it("are valid pipes", () => {
        const unused = {} as never
        const catalog = registerStepsOver(
            { sources: unused, vectors: unused, bm25: unused, metadata: unused, graph: unused },
            { catalog: StepCatalog.create() },
        )
        for (const steps of Object.values(EXAMPLES)) {
            assert.equal(catalog.parseSteps(steps as never).length, steps.length)
        }
    })

    it("name metadata that the lessons have, as they are stored", async () => {
        const lessons = [...(await readLessons()).values()]
        const tuples = JSON.stringify(EXAMPLES).matchAll(/\{"key":"(\w+)","value":"([^"]+)"\}/g)
        for (const [, key, value] of tuples) {
            assert.ok(lessons.some(({ metadata }) => metadata[key!]?.includes(value!)), `${key}: ${value}`)
        }
    })

    it("are the pipeline that the instructions teach", () => {
        const limit = { key: "level", value: "grades 4-6" }
        assert.deepEqual(problemsOf(EXAMPLES.onePart as never, { id: "", question: "", expected: [], asks: 1 }), [])
        assert.deepEqual(problemsOf(EXAMPLES.twoParts as never, { id: "", question: "", expected: [], asks: 2 }), [])
        assert.deepEqual(problemsOf(EXAMPLES.limited as never, { id: "", question: "", expected: [], asks: 1, limit }), [])
    })

    it("do not give a benchmark question away", () => {
        const text = JSON.stringify(EXAMPLES).toLowerCase()
        for (const { question } of [...QUESTIONS, ...PRACTICE]) {
            assert.ok(!text.includes(question.toLowerCase().replace(/\?$/, "")), question)
        }
    })
})

describe("fuse", () => {
    it("keeps both parts of a question that were searched one by one", () => {
        assert.deepEqual(fuse([["x", "birds"], ["seasons", "y"], ["birds", "x"], ["seasons"]]).slice(0, 3).sort(), ["birds", "seasons", "x"])
    })

    it("keeps the order of a single search, and is empty without any", () => {
        assert.deepEqual(fuse([["b", "a"], []]), ["b", "a"])
        assert.deepEqual(fuse([]), [])
    })
})
