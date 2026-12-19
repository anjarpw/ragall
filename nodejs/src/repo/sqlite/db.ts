import { DatabaseSync, type SQLInputValue } from "node:sqlite"

/**
 * Opens the database file, creating it if needed. ":memory:" keeps everything in memory.
 * Other processes may use the same file: they can read during a write, and writes wait for each other.
 */
export function openSqlite(path: string): DatabaseSync {
    const db = new DatabaseSync(path)
    // without foreign keys, deleting an anchor would leave its rows in the indexes
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON")
    return db
}

/** Every row of a query. Its parameters are named, e.g. ":id" for { id }. */
export function all<R>(db: DatabaseSync, sql: string, params: Record<string, SQLInputValue> = {}): R[] {
    return db.prepare(sql).all(params) as R[]
}

/** A list as one parameter, to read with json_each. undefined becomes NULL. */
export function jsonList(values: unknown[] | undefined): string | null {
    return values === undefined ? null : JSON.stringify(values)
}

/**
 * All of work's changes, or none if it throws. work must be synchronous, so that nothing else runs in between.
 * A savepoint, so it also works inside a transaction of the caller's.
 * Start work with a write: after a read, SQLite may fail instead of waiting for another process's write.
 */
export function atomically(db: DatabaseSync, work: () => void): void {
    db.exec("SAVEPOINT ragall")
    try {
        work()
        db.exec("RELEASE ragall")
    } catch (error) {
        try {
            db.exec("ROLLBACK TO ragall; RELEASE ragall")
        } catch {
            // SQLite has already rolled back by itself, e.g. when the disk is full: the first error matters
        }
        throw error
    }
}

/** SQLite's extended result codes: https://www.sqlite.org/rescode.html */
const CONSTRAINT_CODES = { foreignKey: 787, primaryKey: 1555, unique: 2067 }

/** Which constraint the error is a violation of, or undefined for other errors. */
export function violatedConstraint(error: unknown): keyof typeof CONSTRAINT_CODES | undefined {
    const code = typeof error === "object" && error !== null ? (error as { errcode?: unknown }).errcode : undefined
    return (Object.keys(CONSTRAINT_CODES) as (keyof typeof CONSTRAINT_CODES)[]).find(name => CONSTRAINT_CODES[name] === code)
}
