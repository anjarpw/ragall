import type { QueryResult } from "pg"
import type { ExternalSourceRepo } from "../../../src/contracts/repository.js"
import type { Queryable } from "../../../src/repo/postgres/db.js"
import { ANCHOR_SOURCE_UNIQUE } from "../../../src/repo/postgres/schema.js"

export type AnchorRow = {
    id: string
    source_type_key: string
    source_key: string
    source_hash: string
    enriched_source: string | null
}

const result = (rows: object[]) => ({ rows, rowCount: rows.length, command: "", oid: 0, fields: [] }) as unknown as QueryResult<any>

/**
 * An in-memory anchors table that answers the queries PostgresSourceAnchorRepo sends.
 * beforeInsert runs just before an insert, e.g. to simulate another writer.
 */
export function fakeDb(initial: AnchorRow[] = [], hooks: { beforeInsert?: (rows: Map<string, AnchorRow>) => void } = {}) {
    const rows = new Map(initial.map(row => [row.id, row]))
    const queries: [string, unknown[]][] = []

    const db: Queryable = {
        query: async (text: string, values: unknown[] = []) => {
            queries.push([text, values])

            if (text.startsWith("SELECT id, source_type_key")) {
                // ORDER BY array_position: the first position of each id
                const ids = [...new Set(values[0] as string[])]
                return result(ids.flatMap(id => rows.get(id) ?? []))
            }
            if (text.startsWith("SELECT id FROM anchors WHERE source_type_key")) {
                const [type, key] = values
                return result([...rows.values()].filter(r => r.source_type_key === type && r.source_key === key).map(r => ({ id: r.id })))
            }
            if (text.startsWith("INSERT INTO anchors")) {
                hooks.beforeInsert?.(rows)
                const [id, type, key, hash, enriched] = values as [string, string, string, string, string | null]
                const taken = [...rows.values()].some(r => r.source_type_key === type && r.source_key === key && r.id !== id)
                if (taken) {
                    throw Object.assign(new Error("duplicate key"), { code: "23505", constraint: ANCHOR_SOURCE_UNIQUE })
                }
                rows.set(id, { id, source_type_key: type, source_key: key, source_hash: hash, enriched_source: enriched })
                return result([])
            }
            throw new Error(`unexpected query: ${text}`)
        },
    }
    return { db, rows, queries }
}

/** Sources by `${sourceTypeKey}|${sourceKey}`, recording each call. */
export function fakeExternal(initial: Record<string, string> = {}, options: { setResult?: boolean } = {}) {
    const sources = new Map(Object.entries(initial))
    const calls: { get: [string, string][], list: [string, string[]][], set: [string, string, string][] } = { get: [], list: [], set: [] }

    const external: ExternalSourceRepo = {
        get: async (type, key) => {
            calls.get.push([type, key])
            return sources.get(`${type}|${key}`)
        },
        list: async (type, keys) => {
            calls.list.push([type, keys])
            return Object.fromEntries(keys.flatMap(key => {
                const source = sources.get(`${type}|${key}`)
                return source === undefined ? [] : [[key, source]]
            }))
        },
        set: async (type, key, source) => {
            calls.set.push([type, key, source])
            if (options.setResult === false) {
                return false
            }
            sources.set(`${type}|${key}`, source)
            return true
        },
    }
    return { external, sources, calls }
}
