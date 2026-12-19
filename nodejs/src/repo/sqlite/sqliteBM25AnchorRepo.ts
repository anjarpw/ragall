import type { DatabaseSync } from "node:sqlite"
import type { BM25AnchorRepo, BM25Stats } from "../../contracts/repository.js"
import type { AND_OR, BM25Anchor, BM25Map, RetrievedBM25Anchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import { all, atomically, jsonList } from "./db.js"

/** The bm25_anchors table. Keywords are compared as they are: nothing lowercases or stems them. */
export class SqliteBM25AnchorRepo implements BM25AnchorRepo {
    constructor(private readonly db: DatabaseSync) { }

    /** Not ranked. Each anchor comes with all of its keywords, which BM25 needs for its length. */
    async listByKeywords(keywords: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedBM25Anchor[]> {
        const terms = [...new Set(keywords)]
        if (terms.length === 0 || whitelistAnchorIds?.length === 0) {
            return []
        }

        const rows = all<AnchorRow & { keywords: string }>(this.db,
            `SELECT ${ANCHOR_COLUMNS}, (
                SELECT json_group_object(k.keyword, k.count) FROM bm25_anchors k WHERE k.anchor_id = a.id
            ) AS keywords
            FROM (
                SELECT anchor_id FROM bm25_anchors
                WHERE keyword IN (SELECT value FROM json_each(:terms))
                    AND (:whitelist IS NULL OR anchor_id IN (SELECT value FROM json_each(:whitelist)))
                GROUP BY anchor_id
                HAVING COUNT(*) >= :needed
            ) hit
            JOIN anchors a ON a.id = hit.anchor_id
            ORDER BY a.id`,
            { terms: jsonList(terms), whitelist: jsonList(whitelistAnchorIds), needed: type === "AND" ? terms.length : 1 },
        )

        return rows.map(row => {
            const stored = JSON.parse(row.keywords) as BM25Map
            return {
                ...toAnchorBase(row, { keywords: stored }),
                retrieval: {
                    method: "search:keywords",
                    search: terms,
                    found: Object.fromEntries(terms
                        .filter(term => Object.hasOwn(stored, term))
                        .map(term => [term, stored[term]!])),
                },
            }
        })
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
        const { anchorId } = data
        const row = findAnchorRow(this.db, anchorId)

        atomically(this.db, () => {
            this.db.prepare("DELETE FROM bm25_anchors WHERE anchor_id = :anchorId").run({ anchorId })
            const insert = this.db.prepare(
                "INSERT INTO bm25_anchors (anchor_id, keyword, count) VALUES (:anchorId, :keyword, :count)")
            for (const [keyword, count] of entries) {
                insert.run({ anchorId, keyword, count })
            }
        })

        return [toAnchorBase(row, { keywords: Object.fromEntries(entries) })]
    }

    /** Removes the anchor's keywords, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<BM25Anchor> {
        const row = findAnchorRow(this.db, anchorId)
        const removed = all<{ keyword: string, count: number }>(this.db,
            "DELETE FROM bm25_anchors WHERE anchor_id = :anchorId RETURNING keyword, count", { anchorId })

        return toAnchorBase(row, { keywords: Object.fromEntries(removed.map(r => [r.keyword, r.count])) })
    }

    /** The stored keywords that contain substr, ignoring case, in order. "" gives all of them. */
    async getAvailableBM25Keywords(substr: string): Promise<string[]> {
        // filtered here, because SQLite's lower() only knows ASCII letters
        const wanted = substr.toLowerCase()
        return all<{ keyword: string }>(this.db, "SELECT DISTINCT keyword FROM bm25_anchors ORDER BY keyword")
            .map(row => row.keyword)
            .filter(keyword => keyword.toLowerCase().includes(wanted))
    }

    /** Over the anchors that have keywords. docFreq has no entry for a term that no anchor has. */
    async getStats(terms: string[]): Promise<BM25Stats> {
        const [totals] = all<{ chunks: number, words: number }>(this.db,
            "SELECT COUNT(DISTINCT anchor_id) AS chunks, COALESCE(SUM(count), 0) AS words FROM bm25_anchors")
        const frequencies = all<{ keyword: string, frequency: number }>(this.db,
            `SELECT keyword, COUNT(*) AS frequency FROM bm25_anchors
            WHERE keyword IN (SELECT value FROM json_each(:terms)) GROUP BY keyword`,
            { terms: jsonList(terms) })

        const { chunks, words } = totals!
        return {
            totalChunks: chunks,
            avgLength: chunks === 0 ? 0 : words / chunks,
            docFreq: Object.fromEntries(frequencies.map(r => [r.keyword, r.frequency])),
        }
    }
}
