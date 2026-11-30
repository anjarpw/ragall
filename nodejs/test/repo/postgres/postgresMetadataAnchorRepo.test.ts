import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { Metadata } from "../../../src/models/anchor.js"
import { PostgresMetadataAnchorRepo } from "../../../src/repo/postgres/postgresMetadataAnchorRepo.js"
import { ids } from "../../helpers.js"
import { addAnchors, count, stored, testDatabase, type TestDatabase } from "./testDatabase.js"

describe("PostgresMetadataAnchorRepo", () => {
    let database: TestDatabase
    let repo: PostgresMetadataAnchorRepo

    before(async () => { database = await testDatabase() })
    after(async () => { await database.close() })
    beforeEach(async () => {
        await database.clear()
        await addAnchors(database.db, "a", "b", "c")
        repo = new PostgresMetadataAnchorRepo(database.db)
        await upsert("a", { region: ["europe", "asia"], aspect: ["economy"] })
        await upsert("b", { region: ["europe"], aspect: ["war"] })
        await upsert("c", { region: ["africa"] })
    })

    const upsert = (anchorId: string, metadata: Metadata) => repo.upsert({ ...stored(anchorId), structure: { metadata } })
    const europe = { key: "region", value: "europe" }
    const economy = { key: "aspect", value: "economy" }

    describe("what is available", () => {
        test("lists every key with an empty list", async () => {
            assert.deepEqual(await repo.getAvailableMetadataKeys(), { aspect: [], region: [] })
        })

        test("lists the values of every key, or of the keys asked for, each once and in order", async () => {
            const region = ["africa", "asia", "europe"]
            assert.deepEqual(await repo.getAvailableMetadata(), { aspect: ["economy", "war"], region })
            assert.deepEqual(await repo.getAvailableMetadata(["region", "unknown"]), { region })
            assert.deepEqual(await repo.getAvailableMetadata([]), {})
        })
    })

    describe("listByKeyValues", () => {
        test("\"OR\" finds anchors matching any tuple, each with all its metadata", async () => {
            const result = await repo.listByKeyValues([europe, economy], "OR")

            assert.deepEqual(ids(result), ["a", "b"])
            assert.deepEqual(result[1], {
                ...stored("b"),
                structure: { metadata: { region: ["europe"], aspect: ["war"] } },
                retrieval: { method: "search:params", search: [europe, economy], found: [europe] },
            })
            assert.deepEqual(result[0]!.structure.metadata, { region: ["asia", "europe"], aspect: ["economy"] })
        })

        test("\"AND\" needs every tuple", async () => {
            assert.deepEqual(ids(await repo.listByKeyValues([europe, economy], "AND")), ["a"])
            assert.deepEqual(await repo.listByKeyValues([europe, { key: "aspect", value: "art" }], "AND"), [])
        })

        test("a tuple without a value matches any value of the key", async () => {
            const result = await repo.listByKeyValues([{ key: "aspect" }], "AND")

            assert.deepEqual(ids(result), ["a", "b"])
            assert.deepEqual(result[0]!.retrieval.found, [economy])
            assert.deepEqual(ids(await repo.listByKeyValues([{ key: "region" }, { key: "aspect" }], "AND")), ["a", "b"])
        })

        test("searches only within the whitelist", async () => {
            assert.deepEqual(ids(await repo.listByKeyValues([europe], "OR", ["b", "c"])), ["b"])
            assert.deepEqual(await repo.listByKeyValues([europe], "OR", []), [])
        })

        test("returns nothing for no tuples", async () => {
            assert.deepEqual(await repo.listByKeyValues([], "OR"), [])
        })
    })

    describe("upsert", () => {
        test("replaces the anchor's metadata, with each value once", async () => {
            const result = await upsert("a", { region: ["europe", "europe"], period: ["medieval"], unused: [] })

            assert.deepEqual(result, { ...stored("a"), structure: { metadata: { region: ["europe"], period: ["medieval"] } } })
            const [a] = await repo.listByKeyValues([{ key: "period" }], "OR")
            assert.deepEqual(a!.structure.metadata, { region: ["europe"], period: ["medieval"] })
            assert.deepEqual(await repo.listByKeyValues([economy], "OR"), [])
        })

        test("with no metadata, removes it all", async () => {
            await upsert("c", {})
            assert.deepEqual(await repo.listByKeyValues([{ key: "region", value: "africa" }], "OR"), [])
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(upsert("zz", { x: ["y"] }), { message: 'anchor "zz" not found' })
        })
    })

    describe("remove", () => {
        test("removes the metadata but not the anchor, returning what was removed", async () => {
            assert.deepEqual(await repo.remove("a"), {
                ...stored("a"),
                structure: { metadata: { region: ["asia", "europe"], aspect: ["economy"] } },
            })
            assert.deepEqual(ids(await repo.listByKeyValues([{ key: "region" }], "OR")), ["b", "c"])
            assert.equal(await count(database.db, "anchors"), 3)
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(repo.remove("zz"), { message: 'anchor "zz" not found' })
        })
    })
})
