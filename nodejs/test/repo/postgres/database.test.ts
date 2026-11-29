// Runs against a real Postgres with pgvector. Opt in with RAGALL_PG_URL, e.g.
// RAGALL_PG_URL=postgres://user:password@localhost:5432/ragall_test
// Everything is created in a new schema, which is dropped at the end.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, test } from "node:test"
import pg from "pg"
import { createSchema } from "../../../src/repo/postgres/schema.js"
import { PostgresSourceAnchorRepo } from "../../../src/repo/postgres/postgresSourceAnchorRepo.js"
import { ids } from "../../helpers.js"
import { fakeExternal } from "./fakes.js"

const url = process.env.RAGALL_PG_URL
const skip = url ? false : "set RAGALL_PG_URL to run against a real Postgres"

describe("Postgres", { skip }, () => {
    const schema = `ragall_test_${randomUUID().replaceAll("-", "")}`
    const client = new pg.Client({ connectionString: url })

    before(async () => {
        await client.connect()
        await client.query(`CREATE SCHEMA ${schema}`)
        // public too, where the vector extension usually is
        await client.query(`SET search_path TO ${schema}, public`)
        await createSchema(client, { dimensions: 3 })
    })

    after(async () => {
        await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
        await client.end()
    })

    test("the schema can be created again", async () => {
        await createSchema(client, { dimensions: 3 })
    })

    test("PostgresSourceAnchorRepo: set, then list and get, in the order asked for", async () => {
        const { external } = fakeExternal()
        const warnings: string[] = []
        const repo = new PostgresSourceAnchorRepo(client, external, message => warnings.push(message))

        for (const [anchorId, sourceKey, source] of [["x1", "x.md#0", "first"], ["x2", "x.md#1", "second"], ["x3", "x.md#2", "third"]]) {
            assert.equal(await repo.set({ anchorId: anchorId!, sourceTypeKey: "file", sourceKey: sourceKey!, sourceHash: "", enrichedSource: "", structure: { source: source! } }), true)
        }

        assert.deepEqual(ids(await repo.listWithoutSource(["x3", "nope", "x1"])), ["x3", "x1"])
        assert.deepEqual((await repo.list(["x2", "x1"])).map(x => x.structure.source), ["second", "first"])
        assert.equal((await repo.get("x3")).structure.source, "third")
        assert.deepEqual(warnings, [])
    })

    test("PostgresSourceAnchorRepo: the unique source key is enforced by the database", async () => {
        const repo = new PostgresSourceAnchorRepo(client, fakeExternal().external, () => { })
        await repo.set({ anchorId: "y1", sourceTypeKey: "file", sourceKey: "y.md", sourceHash: "", enrichedSource: "", structure: { source: "y" } })

        await assert.rejects(
            client.query(`INSERT INTO anchors (id, source_type_key, source_key, source_hash) VALUES ('y2', 'file', 'y.md', 'h')`),
            (error: { code?: string, constraint?: string }) => error.code === "23505" && error.constraint === "anchors_source_unique",
        )
        await assert.rejects(
            repo.set({ anchorId: "y2", sourceTypeKey: "file", sourceKey: "y.md", sourceHash: "", enrichedSource: "", structure: { source: "y" } }),
            /already belongs to anchor "y1"/,
        )
    })
})
