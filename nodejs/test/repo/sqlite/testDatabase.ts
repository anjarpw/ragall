// A real SQLite in memory for the repository tests.
import type { DatabaseSync } from "node:sqlite"
import { all, openSqlite } from "../../../src/repo/sqlite/db.js"
import { createSchema } from "../../../src/repo/sqlite/schema.js"
import { hashSource } from "../../../src/repo/sqlite/sqliteSourceAnchorRepo.js"

export const DIMENSIONS = 3

export type TestDatabase = {
    db: DatabaseSync
    /** Removes every row. */
    clear(): void
    close(): void
}

export function testDatabase(): TestDatabase {
    const db = openSqlite(":memory:")
    createSchema(db, { dimensions: DIMENSIONS })
    return {
        db,
        // cascades to every other table
        clear: () => db.exec("DELETE FROM anchors"),
        close: () => db.close(),
    }
}

/** Adds anchor rows directly: id is also the source key, and its text. */
export function addAnchors(db: DatabaseSync, ...anchorIds: string[]): void {
    const insert = db.prepare(
        "INSERT INTO anchors (id, source_type_key, source_key, source_hash) VALUES (:id, 'test', :id, :hash)")
    for (const id of anchorIds) {
        insert.run({ id, hash: hashSource(id) })
    }
}

/** The anchor that addAnchors stored, without its structure. */
export function stored(anchorId: string) {
    return { anchorId, sourceTypeKey: "test", sourceKey: anchorId, sourceHash: hashSource(anchorId), enrichedSource: "" }
}

export function count(db: DatabaseSync, table: string): number {
    return all<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table}`)[0]!.n
}
