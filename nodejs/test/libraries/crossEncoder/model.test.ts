// Runs the real model, so it downloads it on the first run. Opt in with RAGALL_MODEL_TESTS=1.
import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { TransformersCrossEncoder } from "../../../src/libraries/crossEncoder/crossEncoder.js"
import { CrossEncoderReranker } from "../../../src/libraries/crossEncoder/crossEncoderReranker.js"
import type { SourceAnchor } from "../../../src/models/anchor.js"
import { anchor, ids } from "../../helpers.js"

const skip = process.env.RAGALL_MODEL_TESTS === "1" ? false : "set RAGALL_MODEL_TESTS=1 to run the real model"

describe("cross-encoder model", { skip, timeout: 300_000 }, () => {
    test("ranks the relevant passage first", async () => {
        const passages = {
            unrelated: "The recipe needs two eggs, flour and a cup of milk.",
            relevant: "In medieval Europe, the economy was mostly agricultural and organised around manors.",
            partly: "Europe has many old castles that tourists visit.",
        }
        const items = Object.entries(passages).map(([id, text]) => anchor(id, { method: "anchorId" }, { source: text }) as unknown as SourceAnchor)

        const ranked = await new CrossEncoderReranker(new TransformersCrossEncoder({ batchSize: 2 }))
            .rerank("How did the economy work in medieval Europe?", items)

        assert.equal(ids(ranked)[0], "relevant")
        assert.ok(ranked[0]!.retrieval.rank > 0, `relevant rank: ${ranked[0]!.retrieval.rank}`)
        assert.ok(ranked.at(-1)!.retrieval.rank < 0, `least relevant rank: ${ranked.at(-1)!.retrieval.rank}`)
        console.log(ranked.map(x => `${x.anchorId}: ${x.retrieval.rank.toFixed(3)}`).join(", "))
    })
})
