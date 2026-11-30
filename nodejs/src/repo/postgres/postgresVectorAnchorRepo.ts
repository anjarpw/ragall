import type { Embedder } from "../../contracts/embedder.js"
import type { VectorAnchorRepo } from "../../contracts/repository.js"
import type { RetrievedVectorAnchor, SignedNorm, VectorAnchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import { parseVector, toVectorLiteral, type Queryable } from "./db.js"

/** pgvector's default hnsw.ef_search: a search through the index returns at most this many rows. */
const HNSW_EF_SEARCH = 40

type VectorRow = AnchorRow & { vector: string, similarity: number }

/** The vector_anchors table, searched by cosine similarity. */
export class PostgresVectorAnchorRepo implements VectorAnchorRepo {
    constructor(private readonly db: Queryable, private readonly embedder: Embedder) { }

    /**
     * The anchors most similar to the query, best first, at most limit of them, none below threshold.
     * Without a whitelist, up to 40 results come from the HNSW index (approximate). With a whitelist,
     * a larger limit, or when the index returns too few, every candidate is compared (exact).
     */
    async list(query: string, threshold: SignedNorm, limit: number, whitelistAnchorIds?: string[]): Promise<RetrievedVectorAnchor[]> {
        if (whitelistAnchorIds?.length === 0) {
            return []
        }
        const vector = toVectorLiteral(await this.embedder.embed(query))

        let rows: VectorRow[] | undefined
        if (whitelistAnchorIds === undefined && limit <= HNSW_EF_SEARCH) {
            const nearest = await this.nearest(vector, limit)
            // too few: the table is small, or deleted rows still take up places in the index
            if (nearest.length === limit) {
                rows = nearest.filter(row => row.similarity >= threshold)
            }
        }
        rows ??= await this.compareAll(vector, threshold, limit, whitelistAnchorIds)

        return rows.map(row => ({
            ...toAnchorBase(row, { vector: parseVector(row.vector) }),
            retrieval: { method: "search:vector", search: { query, threshold, topK: limit }, similarity: row.similarity },
        }))
    }

    /** Through the HNSW index: only "ORDER BY <distance> LIMIT" can use it. */
    private nearest(vector: string, limit: number): Promise<VectorRow[]> {
        return this.search(
            `SELECT anchor_id, vector, 1 - (vector <=> $1::vector) AS similarity
            FROM vector_anchors
            ORDER BY vector <=> $1::vector
            LIMIT $2`,
            [vector, limit],
        )
    }

    /** Ordering by the similarity keeps the index out of it. */
    private compareAll(vector: string, threshold: SignedNorm, limit: number, whitelist?: string[]): Promise<VectorRow[]> {
        return this.search(
            `SELECT anchor_id, vector, 1 - (vector <=> $1::vector) AS similarity
            FROM vector_anchors
            WHERE ($4::text[] IS NULL OR anchor_id = ANY($4::text[])) AND 1 - (vector <=> $1::vector) >= $2
            ORDER BY similarity DESC, anchor_id
            LIMIT $3`,
            [vector, threshold, limit, whitelist ?? null],
        )
    }

    /** Adds the anchor's columns to the hits, best first. */
    private async search(hits: string, values: unknown[]): Promise<VectorRow[]> {
        const { rows } = await this.db.query<VectorRow>(
            `SELECT ${ANCHOR_COLUMNS}, hit.vector::text AS vector, hit.similarity
            FROM (${hits}) hit
            JOIN anchors a ON a.id = hit.anchor_id
            ORDER BY hit.similarity DESC, a.id`,
            values,
        )
        return rows
    }

    /**
     * Writes the anchor's vector, replacing any it had. The anchor must exist: set it with SourceAnchorRepo first.
     * Returns the anchor with the vector as given (Postgres stores it in single precision).
     */
    async upsert(data: VectorAnchor): Promise<VectorAnchor> {
        const vector = toVectorLiteral(data.structure.vector)
        const row = await findAnchorRow(this.db, data.anchorId)
        await this.db.query(
            `INSERT INTO vector_anchors (anchor_id, vector) VALUES ($1, $2::vector)
            ON CONFLICT (anchor_id) DO UPDATE SET vector = EXCLUDED.vector`,
            [data.anchorId, vector],
        )
        return toAnchorBase(row, { vector: data.structure.vector })
    }

    /** Removes the anchor's vector, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<VectorAnchor> {
        const row = await findAnchorRow(this.db, anchorId)
        const { rows } = await this.db.query<{ vector: string }>(
            `DELETE FROM vector_anchors WHERE anchor_id = $1 RETURNING vector::text AS vector`, [anchorId])
        if (!rows[0]) {
            throw new Error(`anchor "${anchorId}" has no vector`)
        }
        return toAnchorBase(row, { vector: parseVector(rows[0].vector) })
    }
}
