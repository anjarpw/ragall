/**
 * Loads the lessons in source/ into a SQLite database, ragall.db next to this file. From nodejs/:
 *
 *     npm run sample:kids
 *
 * One lesson is one anchor, found by keywords, vector, metadata (id, title, topic, level, tags), and by its
 * "Connected ideas", which become graph connections. The weight of a connection is how similar its two lessons are.
 * The texts stay in source/: the database only refers to them.
 *
 * A local Ollama model writes a short context for each lesson. It is stored in the database as the anchor's
 * enriched_source, and is searched together with the lesson. To choose the model, set OLLAMA_MODEL.
 *
 * All or nothing, and safe to run again: lessons are updated, and those no longer in source/ are removed.
 * A lesson whose text has not changed keeps its context, so only the first run is slow.
 */
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import {
    AnchorStoreManager, BM25StoreManager, MetadataStoreManager, VectorStoreManager, RagInitialStoreManager,
} from "../../nodejs/src/ingestion/seeding/index.js"
import type { SourceOf } from "../../nodejs/src/ingestion/index.js"
import { DEFAULT_EMBEDDER_DIMENSIONS, TransformersEmbedder } from "../../nodejs/src/libraries/embedder/index.js"
import type { GraphVertex, Vector } from "../../nodejs/src/models/index.js"
import { all } from "../../nodejs/src/repo/sqlite/db.js"
import { parseVector } from "../../nodejs/src/repo/sqlite/vector.js"
import {
    openSqlite, createSchema, SqliteBM25AnchorRepo, SqliteGraphAnchorRepo, SqliteMetadataAnchorRepo, hashSource,
    SqliteSourceAnchorRepo, SqliteVectorAnchorRepo,
} from "../../nodejs/src/repo/sqlite/index.js"
import { LessonEnricher, ollama, surroundingsOf } from "./enrich.mjs"
import { LessonSourceRepo, readLessons, SOURCE_TYPE, type Lesson } from "./lessons.mjs"

const DATABASE_FILE = join(import.meta.dirname, "ragall.db")
const CONNECTION_TAG = "connected idea"
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen3:4b-instruct"

function toItem(lesson: Lesson): SourceOf<Lesson> {
    return {
        getKey: () => ({ sourceTypeKey: SOURCE_TYPE, sourceKey: lesson.sourceKey }),
        getSource: () => lesson.text,
        getRef: () => lesson,
    }
}

/** Gives the enricher a context for every lesson: the stored one if the text has not changed, else a new one. */
async function enrichAll(db: DatabaseSync, lessons: Lesson[], enricher: LessonEnricher): Promise<void> {
    const stored = new Map(all<{ id: string, hash: string, context: string }>(db,
        `SELECT id, source_hash AS hash, enriched_source AS context FROM anchors
        WHERE source_type_key = :type AND enriched_source IS NOT NULL`, { type: SOURCE_TYPE },
    ).map(row => [row.id, row]))
    for (const { anchorId, text } of lessons) {
        const anchor = stored.get(anchorId)
        if (anchor?.hash === hashSource(text)) {
            enricher.remember(text, anchor.context)
        }
    }

    const missing = lessons.filter(({ text }) => !enricher.knows(text))
    console.log(`${lessons.length - missing.length} lessons keep their context, ${missing.length} get one from ${OLLAMA_MODEL}`)
    for (const [i, lesson] of missing.entries()) {
        await enricher.enhance(lesson.text, surroundingsOf(lesson))
        console.log(`${i + 1}/${missing.length} ${lesson.sourceKey}`)
    }
}

/** The stored vector of each lesson, by its anchorId. */
function vectorsOf(db: DatabaseSync): Map<string, Vector> {
    const rows = all<{ id: string, vector: Uint8Array }>(db, "SELECT anchor_id AS id, vector FROM vector_anchors")
    return new Map(rows.map(({ id, vector }) => [id, parseVector(vector)]))
}

/** The cosine similarity, from -1 to 1. The embedder's vectors have length 1, so it is their dot product. */
function similarity(a: Vector, b: Vector): number {
    const product = a.reduce((sum, value, i) => sum + value * b[i]!, 0)
    return Math.max(-1, Math.min(1, product)) // rounding may go just past 1, which a weight must not
}

async function run() {
    const lessons = await readLessons() // before opening the database, so that a bad file changes nothing

    const db = openSqlite(DATABASE_FILE)
    try {
        createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS })
        const embedder = new TransformersEmbedder() // the model is downloaded on first use
        const graph = new SqliteGraphAnchorRepo(db, embedder)
        const enricher = new LessonEnricher(ollama(OLLAMA_MODEL))
        const manager = new RagInitialStoreManager<Lesson>(
            new AnchorStoreManager<Lesson>(new SqliteSourceAnchorRepo(db, new LessonSourceRepo()), enricher),
            [
                new BM25StoreManager(new SqliteBM25AnchorRepo(db)),
                new VectorStoreManager(new SqliteVectorAnchorRepo(db, embedder), embedder),
                new MetadataStoreManager(new SqliteMetadataAnchorRepo(db), (_text, anchor) => lessons.get(anchor.sourceKey)!.metadata),
            ],
        )

        // before the transaction: it takes minutes, and would keep other processes from writing
        await enrichAll(db, [...lessons.values()], enricher)

        // closing the database without reaching COMMIT undoes everything
        db.exec("BEGIN IMMEDIATE")

        const anchorIds = [...lessons.values()].map(lesson => lesson.anchorId)
        const { changes: removed } = db.prepare(
            `DELETE FROM anchors WHERE source_type_key = :type AND id NOT IN (SELECT value FROM json_each(:anchorIds))`,
        ).run({ type: SOURCE_TYPE, anchorIds: JSON.stringify(anchorIds) })

        const { stored, failed } = await manager.storeAll([...lessons.values()].map(toItem))
        if (failed.length > 0) {
            const reasons = failed.map(({ key, stage, error }) => `${key.sourceKey} (${stage}): ${error instanceof Error ? error.message : error}`)
            throw new Error(`nothing was migrated:\n${reasons.join("\n")}`)
        }

        // after every anchor exists, because a connection needs both of its ends, and their vectors
        const vectors = vectorsOf(db)
        let connected = 0
        for (const lesson of lessons.values()) {
            const vertices: GraphVertex[] = []
            for (const { toFile, description } of lesson.connections) {
                const target = lessons.get(toFile)
                if (!target) {
                    throw new Error(`nothing was migrated: ${lesson.sourceKey} is connected to ${toFile}, which is not a lesson`)
                }
                vertices.push({
                    vertexId: `${lesson.anchorId}:${target.anchorId}`,
                    toAnchorId: target.anchorId,
                    weight: similarity(vectors.get(lesson.anchorId)!, vectors.get(target.anchorId)!),
                    tag: CONNECTION_TAG,
                    description,
                    descriptionVector: await embedder.embed(description),
                })
            }
            const [current] = await graph.getItselfAndItsNeighbors(lesson.anchorId)
            await graph.removeConnections(lesson.anchorId, current!.structure.vertices.map(vertex => vertex.vertexId))
            await graph.appendNewConnections(lesson.anchorId, vertices)
            connected += vertices.length
        }

        db.exec("COMMIT")
        console.log(`stored ${stored.length} lessons and ${connected} connections in ${DATABASE_FILE}, removed ${removed} old lessons`)
    } finally {
        db.close()
    }
}
await run()
