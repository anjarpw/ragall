import assert from "node:assert/strict"
import { describe, test } from "node:test"
import {
    DEFAULT_CROSS_ENCODER_OPTIONS,
    TransformersCrossEncoder,
    type CrossEncoderOptions,
    type ScoreBatch,
} from "../../../src/libraries/crossEncoder/crossEncoder.js"

/** A fake model: a passage scores its length. Records each load and batch. */
function fakeModel(scoreBatch?: ScoreBatch) {
    const loads: CrossEncoderOptions[] = []
    const batches: [string, string[]][] = []
    const load = async (options: CrossEncoderOptions) => {
        loads.push(options)
        return scoreBatch ?? (async (query: string, passages: string[]) => {
            batches.push([query, passages])
            return passages.map(passage => passage.length)
        })
    }
    return { load, loads, batches }
}

describe("TransformersCrossEncoder", () => {
    test("returns one score per passage, in order", async () => {
        const model = fakeModel()
        const encoder = new TransformersCrossEncoder({}, model.load)

        assert.deepEqual(await encoder.score("q", ["aaa", "a", "aa"]), [3, 1, 2])
        assert.deepEqual(model.batches, [["q", ["aaa", "a", "aa"]]])
    })

    test("scores in batches of batchSize, keeping the order", async () => {
        const model = fakeModel()
        const encoder = new TransformersCrossEncoder({ batchSize: 2 }, model.load)

        assert.deepEqual(await encoder.score("q", ["a", "bb", "ccc", "dddd", "eeeee"]), [1, 2, 3, 4, 5])
        assert.deepEqual(model.batches.map(([, passages]) => passages), [["a", "bb"], ["ccc", "dddd"], ["eeeee"]])
    })

    test("loads the model with the defaults, overridden by the given options", async () => {
        const model = fakeModel()
        await new TransformersCrossEncoder({ dtype: "fp32" }, model.load).score("q", ["a"])

        assert.deepEqual(model.loads, [{ ...DEFAULT_CROSS_ENCODER_OPTIONS, dtype: "fp32" }])
    })

    test("loads the model once, on first use, even for calls made at the same time", async () => {
        const model = fakeModel()
        const encoder = new TransformersCrossEncoder({}, model.load)
        assert.equal(model.loads.length, 0)

        await Promise.all([encoder.score("q", ["a"]), encoder.score("q", ["b"])])
        await encoder.score("q", ["c"])
        assert.equal(model.loads.length, 1)
    })

    test("does not load the model when there is nothing to score", async () => {
        const model = fakeModel()
        assert.deepEqual(await new TransformersCrossEncoder({}, model.load).score("q", []), [])
        assert.equal(model.loads.length, 0)
    })

    test("tries to load again after a failed load", async () => {
        let attempts = 0
        const encoder = new TransformersCrossEncoder({}, async () => {
            attempts++
            if (attempts === 1) {
                throw new Error("offline")
            }
            return async (_query, passages) => passages.map(() => 1)
        })

        await assert.rejects(encoder.score("q", ["a"]), { message: "offline" })
        assert.deepEqual(await encoder.score("q", ["a"]), [1])
        assert.equal(attempts, 2)
    })

    test("fails when the model returns the wrong number of scores", async () => {
        const encoder = new TransformersCrossEncoder({}, fakeModel(async () => [1]).load)
        await assert.rejects(encoder.score("q", ["a", "b"]), { message: "the model returned 1 scores for 2 passages" })
    })

    test("rejects a batchSize that is not a positive integer", () => {
        for (const batchSize of [0, -1, 1.5]) {
            assert.throws(() => new TransformersCrossEncoder({ batchSize }, fakeModel().load), /batchSize must be a positive integer/)
        }
    })
})
