import type { Queryable } from "./db.js"

export type SchemaOptions = {
    /** The size of the vectors: it must match the embedding model, e.g. 384 for MiniLM models. */
    dimensions: number
}

/** The name of the unique constraint on (source_type_key, source_key). */
export const ANCHOR_SOURCE_UNIQUE = "anchors_source_unique"

/**
 * The statements that create the tables, in order. Every statement can be run again:
 * nothing that already exists is changed. Needs the pgvector extension.
 */
export function schemaStatements({ dimensions }: SchemaOptions): string[] {
    if (!Number.isInteger(dimensions) || dimensions < 1) {
        throw new Error(`dimensions must be a positive integer, got ${dimensions}`)
    }

    return [
        `CREATE EXTENSION IF NOT EXISTS vector`,

        // the source text is not stored here: it is loaded through ExternalSourceRepo
        `CREATE TABLE IF NOT EXISTS anchors (
            id              text PRIMARY KEY,
            source_type_key text NOT NULL,
            source_key      text NOT NULL,
            source_hash     text NOT NULL,
            enriched_source text,
            CONSTRAINT ${ANCHOR_SOURCE_UNIQUE} UNIQUE (source_type_key, source_key)
        )`,

        `CREATE TABLE IF NOT EXISTS vector_anchors (
            anchor_id text PRIMARY KEY REFERENCES anchors (id) ON DELETE CASCADE,
            vector    vector(${dimensions}) NOT NULL
        )`,
        `CREATE INDEX IF NOT EXISTS vector_anchors_vector ON vector_anchors USING hnsw (vector vector_cosine_ops)`,

        // keyword first: a search starts from the keyword
        `CREATE TABLE IF NOT EXISTS bm25_anchors (
            anchor_id text    NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
            keyword   text    NOT NULL,
            count     integer NOT NULL CHECK (count > 0),
            PRIMARY KEY (keyword, anchor_id)
        )`,
        `CREATE INDEX IF NOT EXISTS bm25_anchors_anchor_id ON bm25_anchors (anchor_id)`,

        // one row per anchor: totalChunks = COUNT(*), avgLength = AVG(length)
        `CREATE TABLE IF NOT EXISTS bm25_lengths (
            anchor_id text    PRIMARY KEY REFERENCES anchors (id) ON DELETE CASCADE,
            length    integer NOT NULL CHECK (length >= 0)
        )`,

        // key and value first: a search starts from them, or from the key alone
        `CREATE TABLE IF NOT EXISTS metadata_anchors (
            anchor_id text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
            key       text NOT NULL,
            value     text NOT NULL,
            PRIMARY KEY (key, value, anchor_id)
        )`,
        `CREATE INDEX IF NOT EXISTS metadata_anchors_anchor_id ON metadata_anchors (anchor_id)`,

        // one-way: from_anchor_id points to to_anchor_id. A pair may have several connections, one per tag
        `CREATE TABLE IF NOT EXISTS graph_vertex_anchors (
            vertex_id          text PRIMARY KEY,
            from_anchor_id     text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
            to_anchor_id       text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
            tag                text NOT NULL,
            weight             real NOT NULL CHECK (weight BETWEEN -1 AND 1),
            description        text NOT NULL,
            description_vector vector(${dimensions}) NOT NULL,
            UNIQUE (from_anchor_id, to_anchor_id, tag)
        )`,
        `CREATE INDEX IF NOT EXISTS graph_vertex_anchors_to_anchor_id ON graph_vertex_anchors (to_anchor_id)`,
        `CREATE INDEX IF NOT EXISTS graph_vertex_anchors_tag ON graph_vertex_anchors (tag)`,
        `CREATE INDEX IF NOT EXISTS graph_vertex_anchors_description_vector
            ON graph_vertex_anchors USING hnsw (description_vector vector_cosine_ops)`,
    ]
}

/** Creates whatever is missing. Safe to run at every start. */
export async function createSchema(db: Queryable, options: SchemaOptions): Promise<void> {
    for (const statement of schemaStatements(options)) {
        await db.query(statement)
    }
}
