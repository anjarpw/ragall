import type { BM25AnchorRepo, BM25Stats } from "../../contracts/repository.js"
import type { AND_OR, BM25Anchor, BM25Map, RetrievedBM25Anchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import type { Queryable } from "./db.js"

/** The bm25_anchors table. Keywords are compared as they are: nothing lowercases or stems them. */
export class PostgresBM25AnchorRepo implements BM25AnchorRepo {
    constructor(private readonly db: Queryable) { }

    /** Not ranked. Each anchor comes with all of its keywords, which BM25 needs for its length. */
    async listByKeywords(keywords: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedBM25Anchor[]> {
        const terms = [...new Set(keywords)]
        if (terms.length === 0 || whitelistAnchorIds?.length === 0) {
            return []
        }

        const { rows } = await this.db.query<AnchorRow & { keywords: BM25Map }>(
            `SELECT ${ANCHOR_COLUMNS}, jsonb_object_agg(k.keyword, k.count) AS keywords
            FROM (
                SELECT anchor_id FROM bm25_anchors
                WHERE keyword = ANY($1::text[]) AND ($3::text[] IS NULL OR anchor_id = ANY($3::text[]))
                GROUP BY anchor_id
                HAVING COUNT(*) >= $2
            ) hit
            JOIN anchors a ON a.id = hit.anchor_id
            JOIN bm25_anchors k ON k.anchor_id = a.id
            GROUP BY a.id
            ORDER BY a.id`,
            [terms, type === "AND" ? terms.length : 1, whitelistAnchorIds ?? null],
        )

        return rows.map(row => ({
            ...toAnchorBase(row, { keywords: row.keywords }),
            retrieval: {
                method: "search:keywords",
                search: terms,
                found: Object.fromEntries(terms
                    .filter(term => Object.hasOwn(row.keywords, term))
                    .map(term => [term, row.keywords[term]!])),
            },
        }))
    }

    /**
     * Replaces the anchor's keywords with data's. The anchor must exist: set it with SourceAnchorRepo first.
     * Returns the anchor as stored.
     */
    async upsert(data: BM25Anchor): Promise<BM25Anchor[]> {
        const entries = Object.entries(data.structure.keywords)
        for (const [keyword, count] of entries) {
            if (!Number.isInteger(count) || count < 1) {
                throw new Error(`the count of keyword "${keyword}" must be a positive integer, got ${count}`)
            }
        }
        const row = await findAnchorRow(this.db, data.anchorId)

        // one statement, so it is atomic; the delete and the insert touch different keywords
        await this.db.query(
            `WITH removed AS (
                DELETE FROM bm25_anchors WHERE anchor_id = $1::text AND keyword <> ALL($2::text[])
            )
            INSERT INTO bm25_anchors (anchor_id, keyword, count)
            SELECT $1::text, t.keyword, t.count FROM unnest($2::text[], $3::int[]) AS t(keyword, count)
            ON CONFLICT (keyword, anchor_id) DO UPDATE SET count = EXCLUDED.count`,
            [data.anchorId, entries.map(([keyword]) => keyword), entries.map(([, count]) => count)],
        )

        return [toAnchorBase(row, { keywords: Object.fromEntries(entries) })]
    }

    /** Removes the anchor's keywords, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<BM25Anchor> {
        const row = await findAnchorRow(this.db, anchorId)
        const { rows } = await this.db.query<{ keyword: string, count: number }>(
            `DELETE FROM bm25_anchors WHERE anchor_id = $1 RETURNING keyword, count`, [anchorId])

        return toAnchorBase(row, { keywords: Object.fromEntries(rows.map(r => [r.keyword, r.count])) })
    }

    /** The stored keywords that contain substr, ignoring case, in order. "" gives all of them. */
    async getAvailableBM25Keywords(substr: string): Promise<string[]> {
        // strpos, not LIKE, so that "%" and "_" are ordinary characters
        const { rows } = await this.db.query<{ keyword: string }>(
            `SELECT DISTINCT keyword FROM bm25_anchors WHERE strpos(lower(keyword), lower($1)) > 0 ORDER BY keyword`,
            [substr])

        return rows.map(row => row.keyword)
    }

    /** Over the anchors that have keywords. docFreq has no entry for a term that no anchor has. */
    async getStats(terms: string[]): Promise<BM25Stats> {
        const [totals, frequencies] = await Promise.all([
            this.db.query<{ total: number, average: number }>(
                `SELECT COUNT(DISTINCT anchor_id)::int AS total,
                    COALESCE(SUM(count)::float8 / NULLIF(COUNT(DISTINCT anchor_id), 0), 0) AS average
                FROM bm25_anchors`),
            this.db.query<{ keyword: string, frequency: number }>(
                `SELECT keyword, COUNT(*)::int AS frequency FROM bm25_anchors
                WHERE keyword = ANY($1::text[]) GROUP BY keyword`,
                [terms]),
        ])

        return {
            totalChunks: totals.rows[0]!.total,
            avgLength: totals.rows[0]!.average,
            docFreq: Object.fromEntries(frequencies.rows.map(r => [r.keyword, r.frequency])),
        }
    }
}
