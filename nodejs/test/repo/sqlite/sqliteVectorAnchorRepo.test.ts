import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { Embedder } from "../../../src/contracts/embedder.js"
import type { Vector } from "../../../src/models/anchor.js"
import { atomically } from "../../../src/repo/sqlite/db.js"
import { SqliteVectorAnchorRepo } from "../../../src/repo/sqlite/sqliteVectorAnchorRepo.js"
import { toBlob } from "../../../src/repo/sqlite/vector.js"
import { VectorRetrieval } from "../../../src/retrieval/vectorRetrieval.js"
import { build, ids, range } from "../../helpers.js"
import { addAnchors, count, stored, testDatabase, type TestDatabase } from "./testDatabase.js"

describe("SqliteVectorAnchorRepo", () => {
    let database: TestDatabase
    let repo: SqliteVectorAnchorRepo
    let embedded: string[]
    const embedder: Embedder = {
        embed: async text => {
            embedded.push(text)
            return [1, 0, 0]
        },
    }

    before(() => { database = testDatabase() })
    after(() => { database.close() })
    beforeEach(async () => {
        database.clear()
        embedded = []
        addAnchors(database.db, "same", "near", "right", "opposite", "none")
        repo = new SqliteVectorAnchorRepo(database.db, embedder)
        await upsert("same", [2, 0, 0])
        await upsert("near", [1, 1, 0])
        await upsert("right", [0, 1, 0])
        await upsert("opposite", [-1, 0, 0])
    })

    const upsert = (anchorId: string, vector: Vector) => repo.upsert({ ...stored(anchorId), structure: { vector } })

    // SQLite has no vector index, so both methods compare every candidate
    for (const [path, method, limit, whitelist] of [
        ["HNSW", "HNSW", 10, undefined],
        ["COMPUTE", "COMPUTE", 10, undefined],
        ["whitelist", "COMPUTE", 10, ["same", "near", "right", "opposite", "none"]],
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

    test("upsert replaces the vector", async () => {
        const result = await upsert("right", [1, 0, 0])

        assert.deepEqual(result, { ...stored("right"), structure: { vector: [1, 0, 0] } })
        assert.deepEqual(ids(await repo.list("q", 0.99, 10, "HNSW")), ["right", "same"])
        assert.equal(count(database.db, "vector_anchors"), 4)
    })

    test("upsert fails for an unknown anchor, a wrong size or a zero vector", async () => {
        await assert.rejects(upsert("zz", [1, 0, 0]), { message: 'anchor "zz" not found' })
        await assert.rejects(upsert("none", [1, 0]), /3 dimensions/)
        await assert.rejects(upsert("none", [0, 0, 0]), { message: "a vector cannot be all zeros" })
    })

    test("remove deletes the vector but not the anchor, returning it", async () => {
        assert.deepEqual(await repo.remove("near"), { ...stored("near"), structure: { vector: [1, 1, 0] } })
        assert.equal(count(database.db, "vector_anchors"), 3)
        assert.equal(count(database.db, "anchors"), 5)
    })

    test("remove fails for an unknown anchor or one without a vector", async () => {
        await assert.rejects(repo.remove("zz"), { message: 'anchor "zz" not found' })
        await assert.rejects(repo.remove("none"), { message: 'anchor "none" has no vector' })
    })

    test("stores in single precision, and rejects what that turns into zeros or infinity", async () => {
        await upsert("none", [0.1, 0, 0])
        const [none] = await repo.list("q", 1, 10, "COMPUTE", ["none"])
        assert.deepEqual(none!.structure.vector, [Math.fround(0.1), 0, 0])

        await assert.rejects(upsert("none", [1e-50, 0, 0]), { message: "a vector cannot be all zeros" })
        await assert.rejects(upsert("none", [1e50, 0, 0]), /only finite numbers/)
    })

    test("fails when the query has another size than the stored vectors", async () => {
        const other = new SqliteVectorAnchorRepo(database.db, { embed: async () => [1, 0] })
        await assert.rejects(other.list("q", -1, 10, "COMPUTE"), /the query has 2 dimensions, but the stored vectors have 3/)
        // the interrupted read does not block what comes next
        await upsert("none", [1, 0, 0])
    })

    test("compares every vector of a table larger than one batch", async () => {
        const many = range(2500)
        const bestLast = (id: string) => [1, 1 - Number(id) / 2500, 0]
        addAnchors(database.db, ...many)
        atomically(database.db, () => {
            const insert = database.db.prepare("INSERT INTO vector_anchors (anchor_id, vector) VALUES (:id, :blob)")
            for (const id of many) {
                insert.run({ id, blob: toBlob(bestLast(id)) })
            }
        })

        assert.deepEqual(ids(await repo.list("q", -1, 4, "COMPUTE")), ["2500", "same", "2499", "2498"])
        assert.equal((await repo.list("q", -1, 5000, "COMPUTE")).length, 2504)
        assert.equal((await repo.list("q", -1, 5000, "COMPUTE", many)).length, 2500)
    })

    test("works with the vector step", async () => {
        const generator = new VectorRetrieval(repo).getStepGenerator()

        assert.deepEqual(ids(await build(generator, { query: "q", basedOnPrevious: false }).run([])), ["same", "near", "right"])
        assert.deepEqual(ids(await build(generator, { query: "q", basedOnPrevious: true }).run(["near"])), ["near"])
    })
})
