import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { BM25Map } from "../../../src/models/anchor.js"
import { SqliteBM25AnchorRepo } from "../../../src/repo/sqlite/sqliteBM25AnchorRepo.js"
import { BM25Retrieval } from "../../../src/retrieval/bm25Retrieval.js"
import { build, ids } from "../../helpers.js"
import { addAnchors, count, stored, testDatabase, type TestDatabase } from "./testDatabase.js"

describe("SqliteBM25AnchorRepo", () => {
    let database: TestDatabase
    let repo: SqliteBM25AnchorRepo

    before(() => { database = testDatabase() })
    after(() => { database.close() })
    beforeEach(async () => {
        database.clear()
        addAnchors(database.db, "a", "b", "c", "empty")
        repo = new SqliteBM25AnchorRepo(database.db)
        await upsert("a", { medieval: 3, economy: 1 })
        await upsert("b", { economy: 2, modern: 2 })
        await upsert("c", { castle: 1 })
    })

    const upsert = (anchorId: string, keywords: BM25Map) => repo.upsert({ ...stored(anchorId), structure: { keywords } })

    describe("listByKeywords", () => {
        test("\"OR\" finds anchors with any keyword, each with all its keywords", async () => {
            const result = await repo.listByKeywords(["medieval", "economy"], "OR")

            assert.deepEqual(ids(result), ["a", "b"])
            assert.deepEqual(result[1], {
                ...stored("b"),
                structure: { keywords: { economy: 2, modern: 2 } },
                retrieval: { method: "search:keywords", search: ["medieval", "economy"], found: { economy: 2 } },
            })
        })

        test("\"AND\" needs every keyword, counting a repeated one once", async () => {
            assert.deepEqual(ids(await repo.listByKeywords(["medieval", "economy", "medieval"], "AND")), ["a"])
            assert.deepEqual(await repo.listByKeywords(["medieval", "castle"], "AND"), [])
        })

        test("searches only within the whitelist", async () => {
            assert.deepEqual(ids(await repo.listByKeywords(["economy"], "OR", ["b", "c"])), ["b"])
            assert.deepEqual(await repo.listByKeywords(["economy"], "OR", []), [])
        })

        test("returns nothing for no keywords or unknown ones", async () => {
            assert.deepEqual(await repo.listByKeywords([], "OR"), [])
            assert.deepEqual(await repo.listByKeywords(["nope", "it's \"quoted\", {x}"], "OR"), [])
        })
    })

    describe("upsert", () => {
        test("replaces the anchor's keywords, leaving other anchors alone", async () => {
            const [result] = await upsert("a", { economy: 5, trade: 1 })

            assert.deepEqual(result, { ...stored("a"), structure: { keywords: { economy: 5, trade: 1 } } })
            assert.deepEqual((await repo.listByKeywords(["trade"], "OR"))[0]!.structure.keywords, { economy: 5, trade: 1 })
            assert.deepEqual(await repo.listByKeywords(["medieval"], "OR"), [])
            assert.deepEqual(ids(await repo.listByKeywords(["modern"], "OR")), ["b"])
        })

        test("with no keywords, removes them all", async () => {
            await upsert("a", {})
            assert.deepEqual(ids(await repo.listByKeywords(["economy", "medieval"], "OR")), ["b"])
        })

        test("keeps keywords with unusual characters", async () => {
            const keyword = "it's \"quoted\", {x} \\ y"
            await upsert("empty", { [keyword]: 1 })
            assert.deepEqual(ids(await repo.listByKeywords([keyword], "OR")), ["empty"])
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(upsert("zz", { x: 1 }), { message: 'anchor "zz" not found' })
        })

        test("rejects a count that is not a positive integer, changing nothing", async () => {
            for (const bad of [0, -1, 1.5]) {
                await assert.rejects(upsert("a", { x: bad }), /count of keyword "x" must be a positive integer/)
            }
            assert.deepEqual(ids(await repo.listByKeywords(["medieval"], "OR")), ["a"])
        })
    })

    describe("remove", () => {
        test("removes the keywords but not the anchor, returning what was removed", async () => {
            assert.deepEqual(await repo.remove("a"), { ...stored("a"), structure: { keywords: { medieval: 3, economy: 1 } } })
            assert.deepEqual(await repo.listByKeywords(["medieval"], "OR"), [])
            assert.equal(count(database.db, "anchors"), 4)
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(repo.remove("zz"), { message: 'anchor "zz" not found' })
        })
    })

    describe("getStats", () => {
        test("counts the anchors with keywords, their average length, and each term's anchors", async () => {
            // lengths: a 4, b 4, c 1; "empty" has no keywords
            assert.deepEqual(await repo.getStats(["economy", "castle", "nope"]), {
                totalChunks: 3,
                avgLength: 3,
                docFreq: { economy: 2, castle: 1 },
            })
        })

        test("is all zero when there are no keywords", async () => {
            database.clear()
            assert.deepEqual(await repo.getStats(["x"]), { totalChunks: 0, avgLength: 0, docFreq: {} })
        })
    })

    test("deleting an anchor deletes its keywords", async () => {
        database.db.exec("DELETE FROM anchors WHERE id = 'a'")
        assert.deepEqual(await repo.listByKeywords(["medieval"], "OR"), [])
    })

    test("lists the stored keywords containing a text, ignoring case, each once", async () => {
        assert.deepEqual(await repo.getAvailableBM25Keywords("E"), ["castle", "economy", "medieval", "modern"])
        assert.deepEqual(await repo.getAvailableBM25Keywords("eco"), ["economy"])
        assert.deepEqual(await repo.getAvailableBM25Keywords("zz"), [])
        // not a wildcard
        assert.deepEqual(await repo.getAvailableBM25Keywords("%"), [])
        assert.equal((await repo.getAvailableBM25Keywords("")).length, 4)
    })

    test("ignores the case of letters outside ASCII too", async () => {
        await upsert("empty", { "école": 1 })
        assert.deepEqual(await repo.getAvailableBM25Keywords("ÉCO"), ["école"])
    })

    test("works with the bm25 step, ranking and filtering", async () => {
        const generator = new BM25Retrieval(repo).getStepGenerator()
        const all = await build(generator, { keywords: ["medieval", "economy"], basedOnPrevious: false }).run([])
        assert.deepEqual(ids(all), ["a", "b"])

        const within = await build(generator, { keywords: ["economy"], basedOnPrevious: true }).run(["b"])
        assert.deepEqual(ids(within), ["b"])
    })
})
