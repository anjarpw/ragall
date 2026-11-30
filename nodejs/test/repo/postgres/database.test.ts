// The schema and PostgresSourceAnchorRepo against a real Postgres: see testDatabase.ts.
import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { SourceAnchor } from "../../../src/models/anchor.js"
import { createSchema } from "../../../src/repo/postgres/schema.js"
import { PostgresSourceAnchorRepo } from "../../../src/repo/postgres/postgresSourceAnchorRepo.js"
import { ids } from "../../helpers.js"
import { fakeExternal } from "./fakes.js"
import { DIMENSIONS, testDatabase, type TestDatabase } from "./testDatabase.js"

const anchor = (anchorId: string, sourceKey: string, source: string): SourceAnchor =>
    ({ anchorId, sourceTypeKey: "file", sourceKey, sourceHash: "", enrichedSource: "", structure: { source } })

describe("Postgres", () => {
    let database: TestDatabase
    before(async () => { database = await testDatabase() })
    beforeEach(async () => { await database.clear() })
    after(async () => { await database.close() })

    test("the schema can be created again", async () => {
        await createSchema(database.db, { dimensions: DIMENSIONS })
    })

    test("PostgresSourceAnchorRepo: set, then list and get, in the order asked for", async () => {
        const warnings: string[] = []
        const repo = new PostgresSourceAnchorRepo(database.db, fakeExternal().external, message => warnings.push(message))

        for (const [anchorId, sourceKey, source] of [["x1", "x.md#0", "first"], ["x2", "x.md#1", "second"], ["x3", "x.md#2", "third"]]) {
            assert.equal(await repo.set(anchor(anchorId!, sourceKey!, source!)), true)
        }

        assert.deepEqual(ids(await repo.listWithoutSource(["x3", "nope", "x1"])), ["x3", "x1"])
        assert.deepEqual((await repo.list(["x2", "x1"])).map(x => x.structure.source), ["second", "first"])
        assert.equal((await repo.get("x3")).structure.source, "third")
        assert.deepEqual(warnings, [])
    })

    test("PostgresSourceAnchorRepo: set again updates the same anchor", async () => {
        const repo = new PostgresSourceAnchorRepo(database.db, fakeExternal().external, () => { })
        await repo.set(anchor("z1", "z.md", "old"))
        await repo.set(anchor("z1", "z.md", "new"))

        assert.equal((await repo.get("z1")).structure.source, "new")
    })

    test("PostgresSourceAnchorRepo: the unique source key is enforced by the database", async () => {
        const repo = new PostgresSourceAnchorRepo(database.db, fakeExternal().external, () => { })
        await repo.set(anchor("y1", "y.md", "y"))

        await assert.rejects(
            database.db.query(`INSERT INTO anchors (id, source_type_key, source_key, source_hash) VALUES ('y2', 'file', 'y.md', 'h')`),
            (error: { code?: string, constraint?: string }) => error.code === "23505" && error.constraint === "anchors_source_unique",
        )
        await assert.rejects(repo.set(anchor("y2", "y.md", "y")), /already belongs to anchor "y1"/)
    })
})
