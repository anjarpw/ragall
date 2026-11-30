import { readFileSync } from "node:fs"
import type { Queryable } from "./db.js"

export type SchemaOptions = {
    /** The size of the vectors: it must match the embedding model, e.g. 384 for MiniLM models. */
    dimensions: number
}

/** The name of the unique constraint on (source_type_key, source_key), as in schema.sql. */
export const ANCHOR_SOURCE_UNIQUE = "anchors_source_unique"

/** Next to this file, both in src and in dist (the build copies it). */
const SCHEMA_SQL = new URL("./schema.sql", import.meta.url)

/**
 * The statements of schema.sql, in order and without comments. Every statement can be run again:
 * nothing that already exists is changed. Needs the pgvector extension.
 */
export function schemaStatements({ dimensions }: SchemaOptions): string[] {
    if (!Number.isInteger(dimensions) || dimensions < 1) {
        throw new Error(`dimensions must be a positive integer, got ${dimensions}`)
    }

    return readFileSync(SCHEMA_SQL, "utf8")
        .replace(/--.*/g, "")
        .replaceAll("{{dimensions}}", String(dimensions))
        .split(";")
        .map(statement => statement.trim())
        .filter(statement => statement !== "")
}

/** Creates whatever is missing. Safe to run at every start. */
export async function createSchema(db: Queryable, options: SchemaOptions): Promise<void> {
    for (const statement of schemaStatements(options)) {
        await db.query(statement)
    }
}
