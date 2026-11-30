import assert from "node:assert/strict"
import { describe, test } from "node:test"
import {
    DEFAULT_EMBEDDER_OPTIONS,
    TransformersEmbedder,
    type EmbedderOptions,
} from "../../../src/libraries/embedder/transformersEmbedder.js"

/** A fake model: a text's vector is [its length, 1]. */
function fakeModel(failures = 0) {
    const loads: EmbedderOptions[] = []
    const load = async (options: EmbedderOptions) => {
        loads.push(options)
        if (loads.length <= failures) {
            throw new Error("offline")
        }
        return async (text: string) => [text.length, 1]
    }
    return { load, loads }
}

describe("TransformersEmbedder", () => {
    test("embeds the text with the loaded model", async () => {
        assert.deepEqual(await new TransformersEmbedder({}, fakeModel().load).embed("abc"), [3, 1])
    })

    test("loads the model with the defaults, overridden by the given options", async () => {
        const model = fakeModel()
        await new TransformersEmbedder({ pooling: "cls" }, model.load).embed("a")

        assert.deepEqual(model.loads, [{ ...DEFAULT_EMBEDDER_OPTIONS, pooling: "cls" }])
    })

    test("loads the model once, on first use, even for calls made at the same time", async () => {
        const model = fakeModel()
        const embedder = new TransformersEmbedder({}, model.load)
        assert.equal(model.loads.length, 0)

        await Promise.all([embedder.embed("a"), embedder.embed("b")])
        await embedder.embed("c")
        assert.equal(model.loads.length, 1)
    })

    test("tries to load again after a failed load", async () => {
        const model = fakeModel(1)
        const embedder = new TransformersEmbedder({}, model.load)

        await assert.rejects(embedder.embed("a"), { message: "offline" })
        assert.deepEqual(await embedder.embed("a"), [1, 1])
        assert.equal(model.loads.length, 2)
    })
})
