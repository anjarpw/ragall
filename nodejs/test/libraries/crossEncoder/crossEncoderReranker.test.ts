import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { CrossEncoder } from "../../../src/libraries/crossEncoder/crossEncoder.js"
import { CrossEncoderReranker, toSignedNorm } from "../../../src/libraries/crossEncoder/crossEncoderReranker.js"
import type { SourceAnchor } from "../../../src/models/anchor.js"
import { anchor, ids } from "../../helpers.js"

const source = (anchorId: string, text: string) => anchor(anchorId, { method: "anchorId" }, { source: text }) as unknown as SourceAnchor

/** A fake encoder that gives each text the score in the map, and records its calls. */
function fakeEncoder(scores: Record<string, number>) {
    const calls: [string, string[]][] = []
    const encoder: CrossEncoder = {
        score: async (query, passages) => {
            calls.push([query, passages])
            return passages.map(passage => scores[passage] ?? 0)
        },
    }
    return { encoder, calls }
}

describe("CrossEncoderReranker", () => {
    test("scores the query against each anchor's source, and sorts best first", async () => {
        const { encoder, calls } = fakeEncoder({ low: -3, high: 4, mid: 1 })
        const result = await new CrossEncoderReranker(encoder).rerank("q", [source("1", "low"), source("2", "high"), source("3", "mid")])

        assert.deepEqual(calls, [["q", ["low", "high", "mid"]]])
        assert.deepEqual(ids(result), ["2", "3", "1"])
    })

    test("records the query and the rank, keeping the anchor's data", async () => {
        const { encoder } = fakeEncoder({ text: 2 })
        const [first] = await new CrossEncoderReranker(encoder).rerank("q", [source("1", "text")])

        assert.deepEqual(first!.retrieval, { method: "rerank", query: "q", rank: toSignedNorm(2) })
        assert.deepEqual(first!.structure, { source: "text" })
        assert.equal(first!.sourceKey, "source-1")
    })

    test("can compare another text of the anchor with the query", async () => {
        const { encoder, calls } = fakeEncoder({})
        const reranker = new CrossEncoderReranker(encoder, item => `${item.enrichedSource}|${item.structure.source}`)
        await reranker.rerank("q", [source("1", "text")])

        assert.deepEqual(calls, [["q", ["|text"]]])
    })

    test("keeps the order of very confident scores, even when their ranks round to 1", async () => {
        const { encoder } = fakeEncoder({ a: 50, b: 60 })
        const result = await new CrossEncoderReranker(encoder).rerank("q", [source("1", "a"), source("2", "b")])

        assert.equal(result[0]!.retrieval.rank, result[1]!.retrieval.rank)
        assert.deepEqual(ids(result), ["2", "1"])
    })

    test("gives rank 0 to the neutral score", async () => {
        const { encoder } = fakeEncoder({ neutral: -8, better: -6 })
        const reranker = new CrossEncoderReranker(encoder, undefined, { neutralScore: -8 })
        const result = await reranker.rerank("q", [source("1", "neutral"), source("2", "better")])

        assert.deepEqual(result.map(({ retrieval }) => retrieval.rank), [toSignedNorm(2), 0])
        assert.throws(() => new CrossEncoderReranker(encoder, undefined, { neutralScore: NaN }), /finite/)
    })

    test("returns nothing, without scoring, when there is nothing to rerank", async () => {
        const { encoder, calls } = fakeEncoder({})
        assert.deepEqual(await new CrossEncoderReranker(encoder).rerank("q", []), [])
        assert.equal(calls.length, 0)
    })
})

describe("toSignedNorm", () => {
    test("maps a logit to -1..1, as 2 * sigmoid - 1", () => {
        assert.equal(toSignedNorm(0), 0)
        assert.ok(Math.abs(toSignedNorm(Math.log(3)) - 0.5) < 1e-12) // 75% relevant
        assert.ok(Math.abs(toSignedNorm(-Math.log(3)) + 0.5) < 1e-12) // 25% relevant
        assert.ok(toSignedNorm(20) <= 1 && toSignedNorm(-20) >= -1)
    })
})
