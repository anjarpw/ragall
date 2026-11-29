// The serializable pipeline definition. Every step returns anchor ids SORTED, best first.
// Ties are broken by anchorId, so the same request gives the same order.

import type { History } from "./anchor.js"

/** Reserved merge name for the list produced by the previous steps. */
export const PREV = "__prev"
/** Reserved merge name for the neighbours found by `expand`. */
export const EXPANDED = "__expanded"

/** Reciprocal rank fusion: score = sum of weight / (k + rank). */
export type Rrf = { op: "rrf", k: number, weights?: Record<string, number> }
/** Only ids found by every branch, ordered by RRF. */
export type Intersect = { op: "intersect", k: number, weights?: Record<string, number> }
export type Merge = Rrf | Intersect

/** Starts a list. No `query` means the user's question. */
export type Search =
    | { op: "bm25", query?: string, limit: number }
    | { op: "vector", query?: string, limit: number, threshold?: number }

/** Search used inside keep/exclude: only looks at the previous ids, so no limit. */
export type Match =
    | { op: "bm25", query?: string }
    | { op: "vector", query?: string, threshold: number }

export type Branches = Record<string, Flow> & { [PREV]?: never }

/** Valid only as the first step of a flow. */
export type Source =
    | Search
    | { op: "parallel", branches: Branches, merge: Merge }

/** Works on the previous ids. */
export type Transform =
    | { op: "mergeWith", branches: Branches, merge: Merge } // previous list joins as PREV
    | { op: "keep", flow: [Match] }                         // order preserved
    | { op: "exclude", flow: [Match] }                      // order preserved
    | { op: "expand", relation: string, depth: number, merge: Rrf } // PREV + EXPANDED
    | { op: "loadRaw" }                                     // order preserved
    | { op: "rerank", model: string, query?: string }
    | { op: "top", n: number }                              // order preserved

export type Flow = [Source, ...Transform[]]

export type Pipeline = { version: 1, flow: Flow }

// Checks the types cannot express, to do before running:
// - rerank needs loadRaw after the last step that adds ids
// - limit, n and depth have a maximum
// - every key in `weights` names a branch (or PREV / EXPANDED where allowed)
// Permission filters are added by code at run time, never written in a Pipeline.

export type Run = {
    query: string // the user's question
    history: History
}

export type Step = (ids: readonly string[], run: Run) => Promise<string[]>

export type OpCategory =
    "retrieve" | "merge" | "expand" | "filter" | "load" | "rerank" | "select"

/** What the MCP `describe_ops` tool returns for each available op. */
export type OpDescriptor = {
    op: string
    category: OpCategory
    description: string
    inputSchema: Record<string, unknown> // JSON Schema
    examples: Array<Record<string, unknown>>
}
