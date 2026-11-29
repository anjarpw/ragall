import type { QueryResult, QueryResultRow } from "pg"

/** What the repositories need from pg: a Pool, a PoolClient or a Client all fit. */
export interface Queryable {
    query<R extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]): Promise<QueryResult<R>>
}

/** True when the error is a violation of the named unique constraint. */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
    if (typeof error !== "object" || error === null) {
        return false
    }
    const { code, constraint: violated } = error as { code?: unknown, constraint?: unknown }
    return code === "23505" && violated === constraint
}
