import pg from "pg"
import type { Queryable } from "../repo/postgres/index.js"

const LOCAL_DATABASE_DIR = ".ragall-db"

/**
 * The database the samples share: the Postgres server (with pgvector) at DATABASE_URL, or else
 * PGlite, kept in .ragall-db. PGlite is for trying the samples: use it from one process at a time.
 */
export async function openDatabase(): Promise<{ db: Queryable, close: () => Promise<void> }> {
    const connectionString = process.env.DATABASE_URL
    if (connectionString) {
        const pool = new pg.Pool({ connectionString })
        return { db: pool, close: () => pool.end() }
    }

    console.warn(`DATABASE_URL is not set: using the local database in ${LOCAL_DATABASE_DIR}`)
    const { PGlite } = await import("@electric-sql/pglite")
    const { vector } = await import("@electric-sql/pglite-pgvector")
    const lite = await PGlite.create({ dataDir: LOCAL_DATABASE_DIR, extensions: { vector } })
    const db: Queryable = { query: async (text: string, values?: unknown[]) => await lite.query(text, values) as any }
    return { db, close: () => lite.close() }
}
