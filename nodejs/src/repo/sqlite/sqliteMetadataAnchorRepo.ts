import type { DatabaseSync } from "node:sqlite"
import type { MetadataAnchorRepo } from "../../contracts/repository.js"
import type { AND_OR, Metadata, MetadataAnchor, MetadataTuple, RetrievedMetadataAnchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import { all, atomically, jsonList } from "./db.js"

type Pair = { key: string, value: string }

/** The metadata_anchors table: one row per anchor, key and value. */
export class SqliteMetadataAnchorRepo implements MetadataAnchorRepo {
    constructor(private readonly db: DatabaseSync) { }

    /**
     * A tuple without a value matches any value of its key. "AND" needs every tuple to match.
     * Not ranked. Each anchor comes with all of its metadata.
     */
    async listByKeyValues(metadataTuples: MetadataTuple[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedMetadataAnchor[]> {
        if (metadataTuples.length === 0 || whitelistAnchorIds?.length === 0) {
            return []
        }

        const rows = all<AnchorRow & { pairs: string }>(this.db,
            `SELECT ${ANCHOR_COLUMNS}, (
                SELECT json_group_array(json_object('key', p.key, 'value', p.value) ORDER BY p.key, p.value)
                FROM metadata_anchors p WHERE p.anchor_id = a.id
            ) AS pairs
            FROM (
                SELECT m.anchor_id
                FROM (
                    SELECT key AS n, value ->> '$.key' AS key, value ->> '$.value' AS value FROM json_each(:tuples)
                ) t
                JOIN metadata_anchors m ON m.key = t.key AND (t.value IS NULL OR m.value = t.value)
                WHERE :whitelist IS NULL OR m.anchor_id IN (SELECT value FROM json_each(:whitelist))
                GROUP BY m.anchor_id
                HAVING COUNT(DISTINCT t.n) >= :needed
            ) hit
            JOIN anchors a ON a.id = hit.anchor_id
            ORDER BY a.id`,
            {
                tuples: jsonList(metadataTuples),
                whitelist: jsonList(whitelistAnchorIds),
                needed: type === "AND" ? metadataTuples.length : 1,
            },
        )

        return rows.map(row => {
            const pairs = JSON.parse(row.pairs) as Pair[]
            const found = pairs.filter(pair => metadataTuples.some(tuple =>
                tuple.key === pair.key && (tuple.value ?? pair.value) === pair.value))
            return {
                ...toAnchorBase(row, { metadata: toMetadata(pairs) }),
                retrieval: { method: "search:params", search: metadataTuples, found },
            }
        })
    }

    /** Every stored key, in order, each with an empty list: getAvailableMetadata gives the values. */
    async getAvailableMetadataKeys(): Promise<Metadata> {
        const rows = all<{ key: string }>(this.db, "SELECT DISTINCT key FROM metadata_anchors ORDER BY key")
        return Object.fromEntries(rows.map(row => [row.key, []]))
    }

    /** The stored values of the keys, or of every key when keys is left out. Unknown keys are left out. */
    async getAvailableMetadata(keys?: string[]): Promise<Metadata> {
        return toMetadata(all<Pair>(this.db,
            `SELECT DISTINCT key, value FROM metadata_anchors
            WHERE :keys IS NULL OR key IN (SELECT value FROM json_each(:keys))
            ORDER BY key, value`,
            { keys: jsonList(keys) }))
    }

    /**
     * Replaces the anchor's metadata with data's. The anchor must exist: set it with SourceAnchorRepo first.
     * Returns the anchor as stored.
     */
    async upsert(data: MetadataAnchor): Promise<MetadataAnchor> {
        const { anchorId } = data
        const pairs = Object.entries(data.structure.metadata)
            .flatMap(([key, values]) => [...new Set(values)].sort().map(value => ({ key, value })))
        const row = findAnchorRow(this.db, anchorId)

        atomically(this.db, () => {
            this.db.prepare("DELETE FROM metadata_anchors WHERE anchor_id = :anchorId").run({ anchorId })
            const insert = this.db.prepare(
                "INSERT INTO metadata_anchors (anchor_id, key, value) VALUES (:anchorId, :key, :value)")
            for (const { key, value } of pairs) {
                insert.run({ anchorId, key, value })
            }
        })

        return toAnchorBase(row, { metadata: toMetadata(pairs) })
    }

    /** Removes the anchor's metadata, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<MetadataAnchor> {
        const row = findAnchorRow(this.db, anchorId)
        const removed = all<Pair>(this.db,
            "DELETE FROM metadata_anchors WHERE anchor_id = :anchorId RETURNING key, value", { anchorId })

        // RETURNING has no order of its own
        const pairs = removed.sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0)
        return toAnchorBase(row, { metadata: toMetadata(pairs) })
    }
}

/** The values keep the order of the pairs. */
function toMetadata(pairs: Pair[]): Metadata {
    const metadata = new Map<string, string[]>()
    for (const { key, value } of pairs) {
        const values = metadata.get(key)
        if (values) {
            values.push(value)
        } else {
            metadata.set(key, [value])
        }
    }
    return Object.fromEntries(metadata)
}
