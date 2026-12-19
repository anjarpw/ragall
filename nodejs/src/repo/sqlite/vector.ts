import type { DatabaseSync } from "node:sqlite"
import type { SignedNorm, Vector } from "../../models/anchor.js"
import { all, jsonList } from "./db.js"

/** How many rows of vectors are in memory at once during a search. */
const BATCH_SIZE = 1000

/** In single precision, as it is stored. */
export function toFloats(vector: Vector): Float32Array {
    const floats = Float32Array.from(vector)
    // checked after the conversion, which turns very large numbers into Infinity and very small ones into 0
    if (floats.length === 0 || !floats.every(Number.isFinite)) {
        throw new Error("a vector needs at least one number, and only finite numbers")
    }
    // its cosine similarity would be NaN
    if (floats.every(x => x === 0)) {
        throw new Error("a vector cannot be all zeros")
    }
    return floats
}

/** What a vector column holds. */
export function toBlob(vector: Vector): Uint8Array {
    return new Uint8Array(toFloats(vector).buffer)
}

/** The reverse of toBlob. */
export function parseVector(blob: Uint8Array): Vector {
    return Array.from(floatsOf(blob))
}

/** A view, not a copy: node:sqlite gives every blob a buffer of its own. */
function floatsOf(blob: Uint8Array): Float32Array {
    return new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / Float32Array.BYTES_PER_ELEMENT)
}

function cosineSimilarity(a: Float32Array, b: Float32Array): SignedNorm {
    if (a.length !== b.length) {
        throw new Error(`the query has ${a.length} dimensions, but the stored vectors have ${b.length}`)
    }
    let dot = 0
    let aa = 0
    let bb = 0
    for (let i = 0; i < a.length; i++) {
        const x = a[i]!
        const y = b[i]!
        dot += x * y
        aa += x * x
        bb += y * y
    }
    // rounding may put it just outside
    return Math.max(-1, Math.min(1, dot / Math.sqrt(aa * bb)))
}

/** Where the vectors are: a table, its vector column, and the column of the anchor they belong to. */
export type VectorColumn = { table: string, anchorId: string, vector: string }

type VectorRow = { position: number, anchor_id: string, vector: Uint8Array }

/**
 * Every vector, or those of the whitelist. In batches, not with iterate(): its statement can be
 * garbage collected in the middle of a long read, which then fails.
 */
function* vectorRows(db: DatabaseSync, { table, anchorId, vector }: VectorColumn, whitelist?: string[]): Generator<VectorRow> {
    const sql = `SELECT rowid AS position, ${anchorId} AS anchor_id, ${vector} AS vector FROM ${table}
        WHERE rowid > :after AND (:whitelist IS NULL OR ${anchorId} IN (SELECT value FROM json_each(:whitelist)))
        ORDER BY rowid LIMIT ${BATCH_SIZE}`
    const ids = jsonList(whitelist)
    let after = 0
    let batch: VectorRow[]
    do {
        batch = all<VectorRow>(db, sql, { after, whitelist: ids })
        yield* batch
        after = batch.at(-1)?.position ?? after
    } while (batch.length === BATCH_SIZE)
}

export type Hit = { anchorId: string, similarity: SignedNorm }

/**
 * Compares every vector, or those of the whitelist, with the query. Best first, at most limit anchors,
 * none below threshold. An anchor with several vectors counts as its most similar one.
 */
export function mostSimilar(
    db: DatabaseSync,
    column: VectorColumn,
    query: Float32Array,
    threshold: SignedNorm,
    limit: number,
    whitelist?: string[],
): Hit[] {
    const best = new Map<string, SignedNorm>()
    for (const row of vectorRows(db, column, whitelist)) {
        const similarity = cosineSimilarity(query, floatsOf(row.vector))
        if (similarity >= threshold && similarity > (best.get(row.anchor_id) ?? -Infinity)) {
            best.set(row.anchor_id, similarity)
        }
    }
    return [...best]
        .map(([anchorId, similarity]) => ({ anchorId, similarity }))
        .sort((x, y) => y.similarity - x.similarity || (x.anchorId < y.anchorId ? -1 : 1))
        .slice(0, limit)
}
