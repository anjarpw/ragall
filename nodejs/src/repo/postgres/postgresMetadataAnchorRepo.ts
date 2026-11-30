import type { MetadataAnchorRepo } from "../../contracts/repository.js"
import type { AND_OR, Metadata, MetadataAnchor, MetadataTuple, RetrievedMetadataAnchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import type { Queryable } from "./db.js"

/** The metadata_anchors table: one row per anchor, key and value. */
export class PostgresMetadataAnchorRepo implements MetadataAnchorRepo {
    constructor(private readonly db: Queryable) { }

    /**
     * A tuple without a value matches any value of its key. "AND" needs every tuple to match.
     * Not ranked. Each anchor comes with all of its metadata.
     */
    async listByKeyValues(metadataTuples: MetadataTuple[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedMetadataAnchor[]> {
        if (metadataTuples.length === 0 || whitelistAnchorIds?.length === 0) {
            return []
        }

        const { rows } = await this.db.query<AnchorRow & { metadata: Metadata, found: MetadataTuple[] }>(
            `SELECT ${ANCHOR_COLUMNS}, hit.found, (
                SELECT jsonb_object_agg(grouped.key, grouped.all_values)
                FROM (
                    SELECT key, jsonb_agg(value ORDER BY value) AS all_values
                    FROM metadata_anchors WHERE anchor_id = a.id GROUP BY key
                ) grouped
            ) AS metadata
            FROM (
                SELECT m.anchor_id, jsonb_agg(DISTINCT jsonb_build_object('key', m.key, 'value', m.value)) AS found
                FROM metadata_anchors m
                JOIN unnest($1::text[], $2::text[]) WITH ORDINALITY AS t(key, value, n)
                    ON m.key = t.key AND (t.value IS NULL OR m.value = t.value)
                WHERE $4::text[] IS NULL OR m.anchor_id = ANY($4::text[])
                GROUP BY m.anchor_id
                HAVING COUNT(DISTINCT t.n) >= $3
            ) hit
            JOIN anchors a ON a.id = hit.anchor_id
            ORDER BY a.id`,
            [
                metadataTuples.map(t => t.key),
                metadataTuples.map(t => t.value ?? null),
                type === "AND" ? metadataTuples.length : 1,
                whitelistAnchorIds ?? null,
            ],
        )

        return rows.map(row => ({
            ...toAnchorBase(row, { metadata: row.metadata }),
            retrieval: { method: "search:params", search: metadataTuples, found: row.found },
        }))
    }

    /** Every stored key, in order, each with an empty list: getAvailableMetadata gives the values. */
    async getAvailableMetadataKeys(): Promise<Metadata> {
        const { rows } = await this.db.query<{ key: string }>(
            `SELECT DISTINCT key FROM metadata_anchors ORDER BY key`)

        return Object.fromEntries(rows.map(row => [row.key, []]))
    }

    /** The stored values of the keys, or of every key when keys is left out. Unknown keys are left out. */
    async getAvailableMetadata(keys?: string[]): Promise<Metadata> {
        const { rows } = await this.db.query<{ key: string, all_values: string[] }>(
            `SELECT key, jsonb_agg(DISTINCT value ORDER BY value) AS all_values
            FROM metadata_anchors
            WHERE $1::text[] IS NULL OR key = ANY($1::text[])
            GROUP BY key
            ORDER BY key`,
            [keys ?? null])

        return Object.fromEntries(rows.map(row => [row.key, row.all_values]))
    }

    /**
     * Replaces the anchor's metadata with data's. The anchor must exist: set it with SourceAnchorRepo first.
     * Returns the anchor as stored.
     */
    async upsert(data: MetadataAnchor): Promise<MetadataAnchor> {
        const metadata: Metadata = Object.fromEntries(Object.entries(data.structure.metadata)
            .map(([key, values]) => [key, [...new Set(values)].sort()] as const)
            .filter(([, values]) => values.length > 0))
        const pairs = Object.entries(metadata).flatMap(([key, values]) => values.map(value => ({ key, value })))
        const row = await findAnchorRow(this.db, data.anchorId)

        // one statement, so it is atomic; the delete and the insert touch different pairs
        await this.db.query(
            `WITH wanted AS (
                SELECT * FROM unnest($2::text[], $3::text[]) AS t(key, value)
            ), removed AS (
                DELETE FROM metadata_anchors m
                WHERE m.anchor_id = $1::text
                    AND NOT EXISTS (SELECT 1 FROM wanted w WHERE w.key = m.key AND w.value = m.value)
            )
            INSERT INTO metadata_anchors (anchor_id, key, value)
            SELECT $1::text, w.key, w.value FROM wanted w
            ON CONFLICT (key, value, anchor_id) DO NOTHING`,
            [data.anchorId, pairs.map(p => p.key), pairs.map(p => p.value)],
        )

        return toAnchorBase(row, { metadata })
    }

    /** Removes the anchor's metadata, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<MetadataAnchor> {
        const row = await findAnchorRow(this.db, anchorId)
        const { rows } = await this.db.query<{ key: string, value: string }>(
            `DELETE FROM metadata_anchors WHERE anchor_id = $1 RETURNING key, value`, [anchorId])

        const metadata = new Map<string, string[]>()
        for (const { key, value } of rows) {
            let values = metadata.get(key)
            if (!values) {
                values = []
                metadata.set(key, values)
            }
            values.push(value)
        }
        return toAnchorBase(row, { metadata: Object.fromEntries([...metadata].map(([key, values]) => [key, values.sort()])) })
    }
}
