import type { AnchorBase } from "../../models/anchor.js"
import type { Queryable } from "./db.js"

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

export async function findAnchorRow(db: Queryable, anchorId: string): Promise<AnchorRow> {
    const { rows } = await db.query<AnchorRow>(`SELECT ${ANCHOR_COLUMNS} FROM anchors a WHERE a.id = $1`, [anchorId])
    if (!rows[0]) {
        throw new Error(`anchor "${anchorId}" not found`)
    }
    return rows[0]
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
