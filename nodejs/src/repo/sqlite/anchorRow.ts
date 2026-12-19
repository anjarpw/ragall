import type { DatabaseSync } from "node:sqlite"
import type { AnchorBase } from "../../models/anchor.js"
import { all, jsonList } from "./db.js"

/** A row of the anchors table. */
export type AnchorRow = {
    id: string
    source_type_key: string
    source_key: string
    source_hash: string
    enriched_source: string | null
}

/** The anchors columns, for a query where the anchors table is aliased as "a". */
export const ANCHOR_COLUMNS = "a.id, a.source_type_key, a.source_key, a.source_hash, a.enriched_source"

/** In the order of anchorIds, each once. Ids that do not exist are left out. */
export function listAnchorRows(db: DatabaseSync, anchorIds: string[]): AnchorRow[] {
    const rows = all<AnchorRow>(db,
        `SELECT ${ANCHOR_COLUMNS} FROM anchors a WHERE a.id IN (SELECT value FROM json_each(:ids))`,
        { ids: jsonList(anchorIds) })
    const byId = new Map(rows.map(row => [row.id, row]))
    return [...new Set(anchorIds)].flatMap(id => byId.get(id) ?? [])
}

export function findAnchorRow(db: DatabaseSync, anchorId: string): AnchorRow {
    const [row] = listAnchorRows(db, [anchorId])
    if (!row) {
        throw new Error(`anchor "${anchorId}" not found`)
    }
    return row
}

/** A NULL enriched_source becomes "". */
export function toAnchorBase<T>(row: AnchorRow, structure: T): AnchorBase<T> {
    return {
        anchorId: row.id,
        sourceTypeKey: row.source_type_key,
        sourceKey: row.source_key,
        sourceHash: row.source_hash,
        enrichedSource: row.enriched_source ?? "",
        structure,
    }
}
