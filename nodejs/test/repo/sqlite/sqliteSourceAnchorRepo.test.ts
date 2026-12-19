import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { SourceAnchor } from "../../../src/models/anchor.js"
import { all } from "../../../src/repo/sqlite/db.js"
import { hashSource, SqliteSourceAnchorRepo } from "../../../src/repo/sqlite/sqliteSourceAnchorRepo.js"
import { ids } from "../../helpers.js"
import { fakeExternal } from "../postgres/fakes.js"
import { count, testDatabase, type TestDatabase } from "./testDatabase.js"

const sourceAnchor = (anchorId: string, sourceKey: string, source: string, enrichedSource = "", sourceTypeKey = "file"): SourceAnchor =>
    ({ anchorId, sourceTypeKey, sourceKey, sourceHash: "ignored", enrichedSource, structure: { source } })

describe("SqliteSourceAnchorRepo", () => {
    let database: TestDatabase
    let external: ReturnType<typeof fakeExternal>
    let warnings: string[]
    let repo: SqliteSourceAnchorRepo

    before(() => { database = testDatabase() })
    after(() => { database.close() })
    beforeEach(async () => {
        database.clear()
        external = fakeExternal()
        warnings = []
        repo = new SqliteSourceAnchorRepo(database.db, external.external, message => warnings.push(message))
        await repo.set(sourceAnchor("a1", "a.md#0", "text one", "enriched"))
        await repo.set(sourceAnchor("a2", "a.md#1", "text two"))
        await repo.set(sourceAnchor("b1", "https://x", "web text", "", "web"))
        external.calls.set.length = 0
    })

    describe("without the source", () => {
        test("lists in the order of the ids, each once, leaving out unknown ones", async () => {
            assert.deepEqual(ids(await repo.listWithoutSource(["b1", "zz", "a1", "b1"])), ["b1", "a1"])
            assert.deepEqual(await repo.listWithoutSource([]), [])
            assert.equal(external.calls.list.length + external.calls.get.length, 0)
        })

        test("gives the columns, with a NULL enriched_source as \"\"", async () => {
            assert.deepEqual(await repo.getWithoutSource("a1"), {
                anchorId: "a1",
                sourceTypeKey: "file",
                sourceKey: "a.md#0",
                sourceHash: hashSource("text one"),
                enrichedSource: "enriched",
                structure: {},
                retrieval: { method: "anchorId" },
            })
            assert.equal((await repo.getWithoutSource("a2")).enrichedSource, "")
        })

        test("get fails when the anchor does not exist", async () => {
            await assert.rejects(repo.getWithoutSource("zz"), { message: 'anchor "zz" not found' })
        })
    })

    describe("list", () => {
        test("loads the sources once per source type, keeping the order of the ids", async () => {
            const result = await repo.list(["a2", "b1", "a1"])

            assert.deepEqual(ids(result), ["a2", "b1", "a1"])
            assert.deepEqual(result.map(x => x.structure.source), ["text two", "web text", "text one"])
            assert.deepEqual(external.calls.list, [["file", ["a.md#1", "a.md#0"]], ["web", ["https://x"]]])
            assert.deepEqual(warnings, [])
        })

        test("leaves out an anchor whose source is missing, and keeps one whose source changed, with warnings", async () => {
            external.sources.delete("file|a.md#1")
            external.sources.set("file|a.md#0", "edited text")

            assert.deepEqual((await repo.list(["a1", "a2"])).map(x => x.structure.source), ["edited text"])
            assert.deepEqual(warnings, [
                'anchor "a1" (source "a.md#0" of type "file"): the source has changed since it was indexed',
                'anchor "a2" (source "a.md#1" of type "file"): the source is missing, so the anchor is left out',
            ])
        })

        test("does not take a source key from the prototype of what the ExternalSourceRepo returns", async () => {
            await repo.set(sourceAnchor("p", "constructor", "x"))
            const other = new SqliteSourceAnchorRepo(database.db, { ...external.external, list: async () => ({}) }, () => { })
            assert.deepEqual(await other.list(["p"]), [])
        })
    })

    describe("get", () => {
        test("loads one source", async () => {
            assert.equal((await repo.get("b1")).structure.source, "web text")
            assert.deepEqual(external.calls.get, [["web", "https://x"]])
        })

        test("fails when the anchor does not exist, or its source is missing", async () => {
            await assert.rejects(repo.get("zz"), { message: 'anchor "zz" not found' })
            external.sources.clear()
            await assert.rejects(repo.get("a1"), { message: 'the source of anchor "a1" is missing' })
        })
    })

    describe("set", () => {
        test("stores an empty enrichedSource as NULL", () => {
            const rows = all<{ enriched_source: string | null }>(database.db, "SELECT enriched_source FROM anchors ORDER BY id")
            assert.deepEqual(rows.map(row => row.enriched_source), ["enriched", null, null])
        })

        test("updates an existing anchor, keeping its index rows", async () => {
            database.db.exec("INSERT INTO bm25_anchors (anchor_id, keyword, count) VALUES ('a1', 'x', 1)")
            await repo.set(sourceAnchor("a1", "moved.md", "new text"))

            const a1 = await repo.get("a1")
            assert.deepEqual([a1.sourceKey, a1.sourceHash, a1.enrichedSource, a1.structure.source], ["moved.md", hashSource("new text"), "", "new text"])
            assert.equal(count(database.db, "anchors"), 3)
            assert.equal(count(database.db, "bm25_anchors"), 1)
        })

        test("fails, without writing the source, when the source key belongs to another anchor", async () => {
            await assert.rejects(
                repo.set(sourceAnchor("other", "a.md#0", "overwrite")),
                { message: 'source "a.md#0" of type "file" already belongs to anchor "a1", so it cannot be set for anchor "other"' },
            )
            assert.equal(external.calls.set.length, 0)
        })

        test("gives the same error when another writer takes the key in the meantime", async () => {
            const slow = new SqliteSourceAnchorRepo(database.db, {
                ...external.external,
                set: async () => {
                    await repo.set(sourceAnchor("rival", "n.md", "rival text"))
                    return true
                },
            })
            await assert.rejects(slow.set(sourceAnchor("n1", "n.md", "t")), /already belongs to anchor "rival"/)
        })

        test("returns false, and writes no anchor, when the source could not be written", async () => {
            const failing = new SqliteSourceAnchorRepo(database.db, fakeExternal({}, { setResult: false }).external)
            assert.equal(await failing.set(sourceAnchor("n1", "n.md", "t")), false)
            assert.equal(count(database.db, "anchors"), 3)
        })
    })
})
