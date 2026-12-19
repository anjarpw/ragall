import type { DatabaseSync } from "node:sqlite"
import type { Embedder } from "../../contracts/embedder.js"
import type { VectorAnchorRepo } from "../../contracts/repository.js"
import type { RetrievedVectorAnchor, SearchMethod, SignedNorm, VectorAnchor } from "../../models/anchor.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import { all, jsonList } from "./db.js"
import { mostSimilar, parseVector, toBlob, toFloats } from "./vector.js"

const VECTORS = { table: "vector_anchors", anchorId: "anchor_id", vector: "vector" }

/** The vector_anchors table, searched by cosine similarity. */
export class SqliteVectorAnchorRepo implements VectorAnchorRepo {
    constructor(private readonly db: DatabaseSync, private readonly embedder: Embedder) { }

    /**
     * The anchors most similar to the query, best first, at most limit of them, none below threshold (-1 to 1).
     * Always compares every candidate (exact): SQLite has no vector index, so "HNSW" computes too.
     */
    async list(query: string, threshold: SignedNorm, limit: number, method: SearchMethod, whitelistAnchorIds?: string[]): Promise<RetrievedVectorAnchor[]> {
        if (whitelistAnchorIds?.length === 0) {
            return []
        }
        const vector = toFloats(await this.embedder.embed(query))
        const hits = mostSimilar(this.db, VECTORS, vector, threshold, limit, whitelistAnchorIds)

        const rows = new Map(all<AnchorRow & { vector: Uint8Array }>(this.db,
            `SELECT ${ANCHOR_COLUMNS}, v.vector FROM anchors a JOIN vector_anchors v ON v.anchor_id = a.id
            WHERE a.id IN (SELECT value FROM json_each(:ids))`,
            { ids: jsonList(hits.map(hit => hit.anchorId)) },
        ).map(row => [row.id, row]))

        return hits.flatMap(({ anchorId, similarity }): RetrievedVectorAnchor[] => {
            const row = rows.get(anchorId)
            // missing: another process has just removed it
            return row === undefined ? [] : [{
                ...toAnchorBase(row, { vector: parseVector(row.vector) }),
                retrieval: { method: "search:vector", search: { query, threshold, topK: limit, method }, similarity },
            }]
        })
    }

    /**
     * Writes the anchor's vector, replacing any it had. The anchor must exist: set it with SourceAnchorRepo first.
     * Returns the anchor with the vector as given (it is stored in single precision).
     */
    async upsert(data: VectorAnchor): Promise<VectorAnchor> {
        const { anchorId, structure: { vector } } = data
        const blob = toBlob(vector)
        const row = findAnchorRow(this.db, anchorId)
        this.db.prepare(
            `INSERT INTO vector_anchors (anchor_id, vector) VALUES (:anchorId, :blob)
            ON CONFLICT (anchor_id) DO UPDATE SET vector = excluded.vector`,
        ).run({ anchorId, blob })
        return toAnchorBase(row, { vector })
    }

    /** Removes the anchor's vector, not the anchor. Returns what was removed. */
    async remove(anchorId: string): Promise<VectorAnchor> {
        const row = findAnchorRow(this.db, anchorId)
        const [removed] = all<{ vector: Uint8Array }>(this.db,
            "DELETE FROM vector_anchors WHERE anchor_id = :anchorId RETURNING vector", { anchorId })
        if (!removed) {
            throw new Error(`anchor "${anchorId}" has no vector`)
        }
        return toAnchorBase(row, { vector: parseVector(removed.vector) })
    }
}
