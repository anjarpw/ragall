import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { Embedder } from "../../../src/contracts/embedder.js"
import type { Vector } from "../../../src/models/anchor.js"
import { PostgresVectorAnchorRepo } from "../../../src/repo/postgres/postgresVectorAnchorRepo.js"
import { VectorRetrieval } from "../../../src/retrieval/vectorRetrieval.js"
import { build, ids, range } from "../../helpers.js"
import { addAnchors, count, stored, testDatabase, type TestDatabase } from "./testDatabase.js"

describe("PostgresVectorAnchorRepo", () => {
    let database: TestDatabase
    let repo: PostgresVectorAnchorRepo
    let embedded: string[]
    const embedder: Embedder = {
        embed: async text => {
            embedded.push(text)
            return [1, 0, 0]
        },
    }

    before(async () => { database = await testDatabase() })
    after(async () => { await database.close() })
    beforeEach(async () => {
        await database.clear()
        embedded = []
        await addAnchors(database.db, "same", "near", "right", "opposite", "none")
        repo = new PostgresVectorAnchorRepo(database.db, embedder)
        await upsert("same", [2, 0, 0])
        await upsert("near", [1, 1, 0])
        await upsert("right", [0, 1, 0])
        await upsert("opposite", [-1, 0, 0])
    })

    const upsert = (anchorId: string, vector: Vector) => repo.upsert({ ...stored(anchorId), structure: { vector } })

    // "HNSW" with a limit up to 40 and no whitelist goes through the index; the others compare every candidate
    for (const [path, method, limit, whitelist] of [
        ["index", "HNSW", 10, undefined],
        ["compute", "COMPUTE", 10, undefined],
        ["compute, large limit", "HNSW", 100, undefined],
        ["compute, whitelist", "HNSW", 10, ["same", "near", "right", "opposite", "none"]],
    ] as const) {
        const list = (threshold: number) => repo.list("q", threshold, limit, method, whitelist && [...whitelist])

        test(`${path}: best first, with the vector and the similarity`, async () => {
            const result = await list(-1)

            assert.deepEqual(ids(result), ["same", "near", "right", "opposite"])
            assert.deepEqual(embedded, ["q"])
            assert.deepEqual(result[0], {
                ...stored("same"),
                structure: { vector: [2, 0, 0] },
                retrieval: { method: "search:vector", search: { query: "q", threshold: -1, topK: limit, method }, similarity: 1 },
            })
            assert.ok(Math.abs(result[1]!.retrieval.similarity - Math.SQRT1_2) < 1e-6)
        })

        test(`${path}: nothing below the threshold`, async () => {
            assert.deepEqual(ids(await list(0)), ["same", "near", "right"])
            assert.deepEqual(ids(await list(0.9)), ["same"])
        })
    }

    test("\"HNSW\" orders by distance, for the index; \"COMPUTE\" never does", async () => {
        const sent: string[] = []
        const spied = new PostgresVectorAnchorRepo({
            query: (text, values) => { sent.push(text); return database.db.query(text, values) },
        }, embedder)
        const usesIndex = () => sent.some(text => text.includes("ORDER BY vector <=>"))

        await spied.list("q", -1, 2, "COMPUTE")
        assert.equal(usesIndex(), false)
        await spied.list("q", -1, 2, "HNSW")
        assert.equal(usesIndex(), true)
    })

    test("returns at most limit anchors", async () => {
        assert.deepEqual(ids(await repo.list("q", -1, 2, "HNSW")), ["same", "near"])
        assert.deepEqual(ids(await repo.list("q", -1, 2, "HNSW", ["right", "opposite", "near"])), ["near", "right"])
    })

    test("searches only within the whitelist", async () => {
        assert.deepEqual(ids(await repo.list("q", -1, 10, "HNSW", ["right", "none"])), ["right"])
    })

    test("does not embed the query for an empty whitelist", async () => {
        assert.deepEqual(await repo.list("q", -1, 10, "HNSW", []), [])
        assert.deepEqual(embedded, [])
    })

    test("returns more than 40 results even when the planner prefers the index", async () => {
        const many = range(60)
        await addAnchors(database.db, ...many)
        for (const id of many) {
            await upsert(id, [1, Number(id) / 100, 0])
        }

        await database.db.query("SET enable_seqscan = off")
        try {
            assert.equal((await repo.list("q", -1, 50, "HNSW")).length, 50)
            assert.equal((await repo.list("q", -1, 40, "HNSW")).length, 40)
        } finally {
            await database.db.query("RESET enable_seqscan")
        }
    })

    test("returns every match when deleted rows still take up places in the index", async () => {
        const many = range(60)
        await addAnchors(database.db, ...many)
        for (const id of many) {
            await upsert(id, [1, Number(id) / 1000, 0])
        }
        // nearer to the query than what is left, and not vacuumed yet
        await database.db.query("DELETE FROM anchors WHERE id = ANY($1::text[])", [many])

        await database.db.query("SET enable_seqscan = off")
        try {
            assert.deepEqual(ids(await repo.list("q", -1, 4, "HNSW")), ["same", "near", "right", "opposite"])
        } finally {
            await database.db.query("RESET enable_seqscan")
        }
    })

    test("upsert replaces the vector", async () => {
        const result = await upsert("right", [1, 0, 0])

        assert.deepEqual(result, { ...stored("right"), structure: { vector: [1, 0, 0] } })
        assert.deepEqual(ids(await repo.list("q", 0.99, 10, "HNSW")), ["right", "same"])
        assert.equal(await count(database.db, "vector_anchors"), 4)
    })

    test("upsert fails for an unknown anchor, a wrong size or a zero vector", async () => {
        await assert.rejects(upsert("zz", [1, 0, 0]), { message: 'anchor "zz" not found' })
        await assert.rejects(upsert("none", [1, 0]), /3 dimensions/)
        await assert.rejects(upsert("none", [0, 0, 0]), { message: "a vector cannot be all zeros" })
    })

    test("remove deletes the vector but not the anchor, returning it", async () => {
        assert.deepEqual(await repo.remove("near"), { ...stored("near"), structure: { vector: [1, 1, 0] } })
        assert.equal(await count(database.db, "vector_anchors"), 3)
        assert.equal(await count(database.db, "anchors"), 5)
    })

    test("remove fails for an unknown anchor or one without a vector", async () => {
        await assert.rejects(repo.remove("zz"), { message: 'anchor "zz" not found' })
        await assert.rejects(repo.remove("none"), { message: 'anchor "none" has no vector' })
    })

    test("works with the vector step", async () => {
        const generator = new VectorRetrieval(repo).getStepGenerator()

        assert.deepEqual(ids(await build(generator, { query: "q", basedOnPrevious: false }).run([])), ["same", "near", "right"])
        assert.deepEqual(ids(await build(generator, { query: "q", basedOnPrevious: true }).run(["near"])), ["near"])
    })
})
