import { readFileSync } from "node:fs"
import type { DatabaseSync } from "node:sqlite"

export type SchemaOptions = {
    /** The size of the vectors: it must match the embedding model, e.g. 384 for MiniLM models. */
    dimensions: number
}

/** Next to this file, both in src and in dist (the build copies it). */
const SCHEMA_SQL = new URL("./schema.sql", import.meta.url)

/** Creates whatever is missing. Safe to run at every start. */
export function createSchema(db: DatabaseSync, { dimensions }: SchemaOptions): void {
    if (!Number.isInteger(dimensions) || dimensions < 1) {
        throw new Error(`dimensions must be a positive integer, got ${dimensions}`)
    }
    db.exec(readFileSync(SCHEMA_SQL, "utf8").replaceAll("{{dimensions}}", String(dimensions)))
}
