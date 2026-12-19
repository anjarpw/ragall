/**
 * Loads the lessons in source/ into a SQLite database, ragall.db next to this file. From nodejs/:
 *
 *     npm run sample:kids
 *
 * One lesson is one anchor, found by keywords, vector, metadata (id, title, topic, level, tags), and by its
 * "Connected ideas", which become graph connections. The texts stay in source/: the database only refers to them.
 *
 * A local Ollama model writes a short context for each lesson. It is stored in the database as the anchor's
 * enriched_source, and is searched together with the lesson. To choose the model, set OLLAMA_MODEL.
 *
 * All or nothing, and safe to run again: lessons are updated, and those no longer in source/ are removed.
 * A lesson whose text has not changed keeps its context, so only the first run is slow.
 */
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { AnchorStoreManager } from "../../nodejs/src/ingestion/seeding/anchorStoreManager.js"
import { BM25StoreManager, MetadataStoreManager, VectorStoreManager } from "../../nodejs/src/ingestion/seeding/indexStoreManagers.js"
import { RagInitialStoreManager } from "../../nodejs/src/ingestion/seeding/ragInitialStoreManager.js"
import type { SourceOf } from "../../nodejs/src/ingestion/source.js"
import { DEFAULT_EMBEDDER_DIMENSIONS, TransformersEmbedder } from "../../nodejs/src/libraries/embedder/transformersEmbedder.js"
import type { GraphVertex } from "../../nodejs/src/models/anchor.js"
import { all, openSqlite } from "../../nodejs/src/repo/sqlite/db.js"
import { createSchema } from "../../nodejs/src/repo/sqlite/schema.js"
import { SqliteBM25AnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteBM25AnchorRepo.js"
import { SqliteGraphAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteGraphAnchorRepo.js"
import { SqliteMetadataAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteMetadataAnchorRepo.js"
import { hashSource, SqliteSourceAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteSourceAnchorRepo.js"
import { SqliteVectorAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteVectorAnchorRepo.js"
import { LessonEnricher, ollama, surroundingsOf } from "./enrich.mjs"
import { LessonSourceRepo, readLessons, SOURCE_TYPE, type Lesson } from "./lessons.mjs"

const DATABASE_FILE = join(import.meta.dirname, "ragall.db")
const CONNECTION_TAG = "connected idea"
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2:3b"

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

        // after every anchor exists, because a connection needs both of its ends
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
                    weight: 1,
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
