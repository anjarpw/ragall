// Runs the real model, so it downloads it on the first run. Opt in with RAGALL_MODEL_TESTS=1.
import assert from "node:assert/strict"
import { describe, test } from "node:test"
import {
    DEFAULT_EMBEDDER_DIMENSIONS,
    TransformersEmbedder,
} from "../../../src/libraries/embedder/transformersEmbedder.js"
import { PostgresVectorAnchorRepo } from "../../../src/repo/postgres/postgresVectorAnchorRepo.js"
import { ids } from "../../helpers.js"
import { addAnchors, stored, testDatabase } from "../../repo/postgres/testDatabase.js"

const skip = process.env.RAGALL_MODEL_TESTS === "1" ? false : "set RAGALL_MODEL_TESTS=1 to run the real model"

describe("embedding model", { skip, timeout: 300_000 }, () => {
    test("indexes passages, then finds the relevant one first", async () => {
        const passages = {
            recipe: "The recipe needs two eggs, flour and a cup of milk.",
            economy: "In medieval Europe, the economy was mostly agricultural and organised around manors.",
            space: "The telescope observed a distant galaxy.",
        }
        const embedder = new TransformersEmbedder()
        const database = await testDatabase(DEFAULT_EMBEDDER_DIMENSIONS)
        try {
            await database.clear()
            const repo = new PostgresVectorAnchorRepo(database.db, embedder)
            for (const [id, text] of Object.entries(passages)) {
                await addAnchors(database.db, id)
                const vector = await embedder.embed(text)
                assert.equal(vector.length, DEFAULT_EMBEDDER_DIMENSIONS)
                assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-3, "normalized")
                await repo.upsert({ ...stored(id), structure: { vector } })
            }

            const result = await repo.list("How did people make a living in the middle ages?", -1, 3, "HNSW")

            assert.equal(ids(result)[0], "economy")
            console.log(result.map(x => `${x.anchorId}: ${x.retrieval.similarity.toFixed(3)}`).join(", "))
        } finally {
            await database.close()
        }
    })
})
