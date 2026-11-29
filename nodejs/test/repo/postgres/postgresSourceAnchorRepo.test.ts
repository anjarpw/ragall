import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { SourceAnchor } from "../../../src/models/anchor.js"
import { hashSource, PostgresSourceAnchorRepo } from "../../../src/repo/postgres/postgresSourceAnchorRepo.js"
import { ids } from "../../helpers.js"
import { fakeDb, fakeExternal, type AnchorRow } from "./fakes.js"

const row = (id: string, type: string, key: string, source: string, enriched: string | null = null): AnchorRow =>
    ({ id, source_type_key: type, source_key: key, source_hash: hashSource(source), enriched_source: enriched })

const sourceAnchor = (anchorId: string, sourceKey: string, source: string, enrichedSource = ""): SourceAnchor =>
    ({ anchorId, sourceTypeKey: "file", sourceKey, sourceHash: "ignored", enrichedSource, structure: { source } })

function setup(rows: AnchorRow[], sources: Record<string, string>, options: Parameters<typeof fakeDb>[1] & { setResult?: boolean } = {}) {
    const db = fakeDb(rows, options)
    const external = fakeExternal(sources, options)
    const warnings: string[] = []
    const repo = new PostgresSourceAnchorRepo(db.db, external.external, message => warnings.push(message))
    return { repo, db, external, warnings }
}

const rows = [
    row("a1", "file", "a.md#0-10", "text one", "enriched"),
    row("a2", "file", "a.md#10-20", "text two"),
    row("b1", "web", "https://x", "web text"),
]
const sources = { "file|a.md#0-10": "text one", "file|a.md#10-20": "text two", "web|https://x": "web text" }

describe("hashSource", () => {
    test("is SHA-256 of the UTF-8 text, in hex", () => {
        assert.equal(hashSource("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    })
})

describe("PostgresSourceAnchorRepo", () => {
    describe("listWithoutSource", () => {
        test("returns the anchors in the order of the ids, leaving out unknown ones", async () => {
            const { repo, external } = setup(rows, sources)
            const result = await repo.listWithoutSource(["b1", "zz", "a1"])

            assert.deepEqual(ids(result), ["b1", "a1"])
            assert.equal(external.calls.list.length + external.calls.get.length, 0)
        })

        test("maps the columns, with no source and a NULL enriched_source as \"\"", async () => {
            const { repo } = setup(rows, sources)
            const [a1, a2] = await repo.listWithoutSource(["a1", "a2"])

            assert.deepEqual(a1, {
                anchorId: "a1",
                sourceTypeKey: "file",
                sourceKey: "a.md#0-10",
                sourceHash: hashSource("text one"),
                enrichedSource: "enriched",
                structure: {},
                retrieval: { method: "anchorId" },
            })
            assert.equal(a2!.enrichedSource, "")
        })

        test("sends the ids as one array parameter", async () => {
            const { repo, db } = setup(rows, sources)
            await repo.listWithoutSource(["a1", "a2"])

            assert.equal(db.queries.length, 1)
            assert.deepEqual(db.queries[0]![1], [["a1", "a2"]])
            assert.match(db.queries[0]![0], /WHERE id = ANY\(\$1::text\[\]\) ORDER BY array_position\(\$1::text\[\], id\)/)
        })

        test("does not query for no ids", async () => {
            const { repo, db } = setup(rows, sources)
            assert.deepEqual(await repo.listWithoutSource([]), [])
            assert.equal(db.queries.length, 0)
        })
    })

    describe("getWithoutSource", () => {
        test("returns the anchor", async () => {
            const { repo } = setup(rows, sources)
            assert.equal((await repo.getWithoutSource("b1")).sourceKey, "https://x")
        })

        test("fails when the anchor does not exist", async () => {
            const { repo } = setup(rows, sources)
            await assert.rejects(repo.getWithoutSource("zz"), { message: 'anchor "zz" not found' })
        })
    })

    describe("list", () => {
        test("loads the sources once per source type, keeping the order of the ids", async () => {
            const { repo, external, warnings } = setup(rows, sources)
            const result = await repo.list(["a2", "b1", "a1"])

            assert.deepEqual(ids(result), ["a2", "b1", "a1"])
            assert.deepEqual(result.map(x => x.structure.source), ["text two", "web text", "text one"])
            assert.deepEqual(external.calls.list, [["file", ["a.md#10-20", "a.md#0-10"]], ["web", ["https://x"]]])
            assert.equal(external.calls.get.length, 0)
            assert.deepEqual(warnings, [])
        })

        test("leaves out an anchor whose source is missing, with a warning", async () => {
            const { repo, warnings } = setup(rows, { ...sources, "file|a.md#10-20": undefined as unknown as string })
            const result = await repo.list(["a1", "a2"])

            assert.deepEqual(ids(result), ["a1"])
            assert.deepEqual(warnings, ['anchor "a2" (source "a.md#10-20" of type "file"): the source is missing, so the anchor is left out'])
        })

        test("keeps an anchor whose source has changed, with a warning", async () => {
            const { repo, warnings } = setup(rows, { ...sources, "file|a.md#0-10": "edited text" })
            const [a1] = await repo.list(["a1"])

            assert.equal(a1!.structure.source, "edited text")
            assert.deepEqual(warnings, ['anchor "a1" (source "a.md#0-10" of type "file"): the source has changed since it was indexed'])
        })

        test("warns with console.warn by default", async t => {
            const warn = t.mock.method(console, "warn", () => { })
            const repo = new PostgresSourceAnchorRepo(fakeDb(rows).db, fakeExternal({}).external)
            await repo.list(["a1"])

            assert.equal(warn.mock.callCount(), 1)
            assert.match(String(warn.mock.calls[0]!.arguments[0]), /the source is missing/)
        })

        test("does not take a source key from the prototype of what the ExternalSourceRepo returns", async () => {
            const db = fakeDb([row("p", "file", "constructor", "x")])
            const repo = new PostgresSourceAnchorRepo(db.db, { ...fakeExternal().external, list: async () => ({}) }, () => { })

            assert.deepEqual(await repo.list(["p"]), [])
        })

        test("loads no source when none of the ids exist", async () => {
            const { repo, external } = setup(rows, sources)
            assert.deepEqual(await repo.list(["zz"]), [])
            assert.equal(external.calls.list.length, 0)
        })

        test("calls nothing for no ids", async () => {
            const { repo, db, external } = setup(rows, sources)
            assert.deepEqual(await repo.list([]), [])
            assert.equal(db.queries.length + external.calls.list.length, 0)
        })
    })

    describe("get", () => {
        test("loads one source with ExternalSourceRepo.get", async () => {
            const { repo, external } = setup(rows, sources)
            const anchor = await repo.get("b1")

            assert.equal(anchor.structure.source, "web text")
            assert.deepEqual(external.calls.get, [["web", "https://x"]])
        })

        test("warns, and still returns the anchor, when its source has changed", async () => {
            const { repo, warnings } = setup(rows, { ...sources, "web|https://x": "new" })

            assert.equal((await repo.get("b1")).structure.source, "new")
            assert.equal(warnings.length, 1)
        })

        test("fails when the anchor does not exist, without loading anything", async () => {
            const { repo, external } = setup(rows, sources)
            await assert.rejects(repo.get("zz"), { message: 'anchor "zz" not found' })
            assert.equal(external.calls.get.length, 0)
        })

        test("fails when the source is missing", async () => {
            const { repo } = setup(rows, {})
            await assert.rejects(repo.get("a1"), { message: 'the source of anchor "a1" is missing' })
        })
    })

    describe("set", () => {
        test("writes the source, then the anchor with a hash computed from the source", async () => {
            const { repo, db, external } = setup([], {})
            assert.equal(await repo.set(sourceAnchor("n1", "n.md#0-5", "new text", "extra")), true)

            assert.deepEqual(external.calls.set, [["file", "n.md#0-5", "new text"]])
            assert.deepEqual(db.rows.get("n1"), row("n1", "file", "n.md#0-5", "new text", "extra"))
        })

        test("stores an empty enrichedSource as NULL", async () => {
            const { repo, db } = setup([], {})
            await repo.set(sourceAnchor("n1", "n.md", "t"))
            assert.equal(db.rows.get("n1")!.enriched_source, null)
        })

        test("updates an existing anchor, e.g. when its source has changed", async () => {
            const { repo, db, external } = setup(rows, sources)
            await repo.set(sourceAnchor("a1", "a.md#0-10", "text one, edited"))

            assert.equal(db.rows.get("a1")!.source_hash, hashSource("text one, edited"))
            assert.equal(external.sources.get("file|a.md#0-10"), "text one, edited")
            assert.equal(db.rows.size, 3)
        })

        test("fails, without writing the source, when the source key belongs to another anchor", async () => {
            const { repo, db, external } = setup(rows, sources)
            await assert.rejects(
                repo.set(sourceAnchor("other", "a.md#0-10", "overwrite")),
                { message: 'source "a.md#0-10" of type "file" already belongs to anchor "a1", so it cannot be set for anchor "other"' },
            )

            assert.equal(external.calls.set.length, 0)
            assert.equal(external.sources.get("file|a.md#0-10"), "text one")
            assert.equal(db.rows.has("other"), false)
        })

        test("gives the same error when another writer takes the key in the meantime", async () => {
            const { repo } = setup([], {}, { beforeInsert: rows => rows.set("rival", row("rival", "file", "n.md", "rival text")) })
            await assert.rejects(repo.set(sourceAnchor("n1", "n.md", "t")), /already belongs to anchor "rival"/)
        })

        test("passes on other database errors", async () => {
            const { repo } = setup([], {}, { beforeInsert: () => { throw new Error("connection lost") } })
            await assert.rejects(repo.set(sourceAnchor("n1", "n.md", "t")), { message: "connection lost" })
        })

        test("returns false, and writes no anchor, when the source could not be written", async () => {
            const { repo, db } = setup([], {}, { setResult: false })

            assert.equal(await repo.set(sourceAnchor("n1", "n.md", "t")), false)
            assert.equal(db.rows.size, 0)
        })
    })
})
