// A real Postgres with pgvector for the repository tests: PGlite (in this process) by default,
// or a server when RAGALL_PG_URL is set, e.g. postgres://user:password@localhost:5432/ragall_test
// On a server, everything is created in a new schema, which is dropped at the end.
import { randomUUID } from "node:crypto"
import { PGlite } from "@electric-sql/pglite"
import { vector } from "@electric-sql/pglite-pgvector"
import pg from "pg"
import type { Queryable } from "../../../src/repo/postgres/db.js"
import { createSchema } from "../../../src/repo/postgres/schema.js"
import { hashSource } from "../../../src/repo/postgres/postgresSourceAnchorRepo.js"

export const DIMENSIONS = 3

export type TestDatabase = {
    db: Queryable
    /** Removes every row. */
    clear(): Promise<void>
    close(): Promise<void>
}

export async function testDatabase(dimensions = DIMENSIONS): Promise<TestDatabase> {
    const url = process.env.RAGALL_PG_URL
    const { db, close } = url ? await server(url) : await inProcess()
    await createSchema(db, { dimensions })
    return {
        db,
        // cascades to every other table
        clear: async () => { await db.query("DELETE FROM anchors") },
        close,
    }
}

async function inProcess() {
    const lite = await PGlite.create({ extensions: { vector } })
    const db: Queryable = { query: async (text: string, values?: unknown[]) => await lite.query(text, values) as any }
    return { db, close: () => lite.close() }
}

async function server(connectionString: string) {
    const schema = `ragall_test_${randomUUID().replaceAll("-", "")}`
    const client = new pg.Client({ connectionString })
    await client.connect()
    await client.query(`CREATE SCHEMA ${schema}`)
    // public too, where the vector extension usually is
    await client.query(`SET search_path TO ${schema}, public`)
    const close = async () => {
        await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`)
        await client.end()
    }
    return { db: client as Queryable, close }
}

/** Adds anchor rows directly: id is also the source key, and its text. */
export async function addAnchors(db: Queryable, ...anchorIds: string[]): Promise<void> {
    for (const id of anchorIds) {
        await db.query(
            "INSERT INTO anchors (id, source_type_key, source_key, source_hash) VALUES ($1, 'test', $1, $2)",
            [id, hashSource(id)],
        )
    }
}

/** The anchor that addAnchors stored, without its structure. */
export function stored(anchorId: string) {
    return { anchorId, sourceTypeKey: "test", sourceKey: anchorId, sourceHash: hashSource(anchorId), enrichedSource: "" }
}

export async function count(db: Queryable, table: string): Promise<number> {
    const { rows } = await db.query<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${table}`)
    return rows[0]!.n
}
