import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { PRACTICE, problemsOf, type Practice } from "../benchmark/composition.mjs"
import { QUESTIONS } from "../benchmark/questions.mjs"
import { readLessons } from "../lessons.mjs"

const ask = (more: Partial<Practice> = {}): Practice => ({ id: "", question: "", expected: [], asks: 1, ...more })
const step = (identifier: string, params: Record<string, unknown> = {}) => ({ identifier, description: "", params })
const search = (basedOnPrevious: boolean) => ({
    tags: [step("metadata", { metadataTuples: [{ key: "tags", value: "a" }], basedOnPrevious })],
    keywords: [step("bm25", { keywords: ["a"], basedOnPrevious })],
    meaning: [step("vector", { query: "a", basedOnPrevious })],
})
const filter = step("metadata", { metadataTuples: [{ key: "topic", value: "Weather" }], basedOnPrevious: false })
const limit = { key: "topic", value: "Weather" }

describe("problemsOf", () => {
    it("finds none in the pipeline, with and without a filter", () => {
        assert.deepEqual(problemsOf([step("merge", { pipes: search(false) }), step("rerank")], ask()), [])
        assert.deepEqual(problemsOf([filter, step("merge", { pipes: search(true) }), step("rerank")], ask({ limit })), [])
    })

    it("tells what is missing", () => {
        assert.deepEqual(problemsOf([step("vector", { basedOnPrevious: false })], ask()), ["no merge"])
        const { meaning, keywords } = search(false)
        assert.deepEqual(problemsOf([step("merge", { pipes: { meaning, keywords } })], ask({ asks: 2 })),
            ["no metadata branch", "no rerank after the merge", "1 vector searches for 2 questions"])
    })

    it("tells a filter that is missing, not asked for, or thrown away", () => {
        const merged = (basedOnPrevious: boolean) => [step("merge", { pipes: search(basedOnPrevious) }), step("rerank")]
        assert.deepEqual(problemsOf(merged(false), ask({ limit })), ['no filter on topic "Weather"'])
        assert.deepEqual(problemsOf([filter, ...merged(true)], ask()), ["a filter that the question does not ask for"])
        assert.deepEqual(problemsOf([filter, ...merged(false)], ask({ limit })), ["a wrong basedOnPrevious"])
        assert.deepEqual(problemsOf(merged(true), ask()), ["a wrong basedOnPrevious"])
    })
})

describe("the practice questions", () => {
    it("are not in the benchmark, and expect lessons that exist and keep to the limit", async () => {
        const lessons = await readLessons()
        for (const { id, question, expected, limit } of PRACTICE) {
            assert.ok(!QUESTIONS.some(other => other.question === question), id)
            for (const name of expected) {
                const lesson = lessons.get(`${name}.md`)
                assert.ok(lesson && (!limit || lesson.metadata[limit.key]?.includes(limit.value)), `${id}: ${name}`)
            }
        }
    })
})
