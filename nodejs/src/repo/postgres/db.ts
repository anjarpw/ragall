import type { QueryResult, QueryResultRow } from "pg"
import type { Vector } from "../../models/anchor.js"

/** pgvector's default hnsw.ef_search: a search through an HNSW index returns at most this many rows. */
export const HNSW_EF_SEARCH = 40

/** What the repositories need from pg: a Pool, a PoolClient or a Client all fit. */
export interface Queryable {
    query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>
}

type PgError = { code?: unknown, constraint?: unknown, detail?: unknown }

function pgError(error: unknown): PgError | undefined {
    return typeof error === "object" && error !== null ? error as PgError : undefined
}

/** True when the error is a violation of the named unique constraint. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
    const e = pgError(error)
    return e?.code === "23505" && e.constraint === constraint
}

/**
 * A readable error for a unique or foreign key violation, e.g.
 * `Key (to_anchor_id)=(x) is not present in table "anchors".`, or undefined for other errors.
 */
export function constraintError(message: string, error: unknown): Error | undefined {
    const e = pgError(error)
    if (e?.code !== "23505" && e?.code !== "23503") {
        return undefined
    }
    return new Error(typeof e.detail === "string" ? `${message}: ${e.detail}` : message, { cause: error })
}

/** The text form pgvector reads, e.g. "[1,2,3]". */
export function toVectorLiteral(vector: Vector): string {
    if (vector.length === 0 || !vector.every(Number.isFinite)) {
        throw new Error("a vector needs at least one number, and only finite numbers")
    }
    // its cosine similarity would be NaN, which Postgres sorts above every number
    if (vector.every(x => x === 0)) {
        throw new Error("a vector cannot be all zeros")
    }
    return `[${vector.join(",")}]`
}

/** The reverse of toVectorLiteral: pgvector's text form is also JSON. */
export function parseVector(text: string): Vector {
    return JSON.parse(text) as Vector
}
