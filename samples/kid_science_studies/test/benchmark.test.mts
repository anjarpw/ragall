import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { cutoffsFrom } from "../benchmark/cutoff.mjs"
import { average, recall, reciprocalRank } from "../benchmark/metrics.mjs"
import { QUESTIONS, type Question } from "../benchmark/questions.mjs"
import { readLessons } from "../lessons.mjs"

describe("the metrics", () => {
    it("reciprocalRank is 1 / the place of the first expected one, within k", () => {
        assert.equal(reciprocalRank(["a", "b", "c"], ["c", "b"], 10), 1 / 2)
        assert.equal(reciprocalRank(["a", "b", "c"], ["c"], 2), 0)
        assert.equal(reciprocalRank([], ["c"], 10), 0)
    })

    it("recall is the share of the expected ones within k", () => {
        assert.equal(recall(["a", "b", "c"], ["a", "c"], 5), 1)
        assert.equal(recall(["a", "b", "c"], ["a", "c"], 2), 1 / 2)
    })

    it("average of nothing is not a number, rather than 0", () => {
        assert.equal(average([1, 2]), 1.5)
        assert.ok(Number.isNaN(average([])))
    })
})

describe("the questions", () => {
    it("are at least 30, with ids of their own, and expect lessons that exist and keep to the limit", async () => {
        const lessons = await readLessons()
        assert.ok(QUESTIONS.length >= 30)
        assert.equal(new Set(QUESTIONS.map(({ id }) => id)).size, QUESTIONS.length)
        for (const { id, type, expected, limit } of QUESTIONS) {
            assert.equal(expected.length === 0, type === "no answer", id)
            for (const name of expected) {
                const lesson = lessons.get(`${name}.md`)
                assert.ok(lesson, `${id}: ${name}`)
                assert.ok(!limit || lesson.metadata[limit.key]?.includes(limit.value), `${id}: ${name}`)
            }
        }
    })
})

describe("cutoffsFrom", () => {
    it("chooses on every other question, and checks on the rest", () => {
        const question = (id: string, expected: string[]): Question => ({ id, type: expected.length ? "simple" : "no answer", question: id, expected })
        const questions = [question("q1", ["a"]), question("q2", ["a"]), question("n1", []), question("n2", [])]
        const { chosen, chosenOn, checkedOn } = cutoffsFrom([
            { id: "q1", lesson: "a", score: -3 }, { id: "q1", lesson: "b", score: -9 },
            { id: "q2", lesson: "a", score: -7 }, { id: "q2", lesson: "b", score: 1 },
            { id: "n1", lesson: "a", score: -11 }, { id: "n2", lesson: "a", score: 0 },
        ], questions)

        assert.equal(chosen, -4) // the highest tried one that still keeps q1's lesson
        assert.deepEqual(chosenOn, { minScore: -4, expectedKept: 1, othersKept: 0, emptied: 1 })
        assert.deepEqual(checkedOn, { minScore: -4, expectedKept: 0, othersKept: 1, emptied: 0 })
    })
})
