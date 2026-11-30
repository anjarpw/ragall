/**
 * Seeds every Markdown file under a folder: one anchor per chunk, indexed by keywords, vector and metadata.
 *
 *     npm run sample:seed -- <folder> [sourceStoreDir]
 *
 * DATABASE_URL: a Postgres server with pgvector. Without it, an in-memory database (PGlite) is used,
 * which is gone when the script ends: good for a trial run only.
 */
import { posix, relative, sep } from "node:path"
import pg from "pg"
import { chunker } from "../../ingestion/chunker.js"
import { recursiveFileExplorer } from "../../ingestion/fileExplorer.js"
import type { SourceOf } from "../../ingestion/source.js"
import { DEFAULT_EMBEDDER_DIMENSIONS, TransformersEmbedder } from "../../libraries/embedder/transformersEmbedder.js"
import type { Queryable } from "../../repo/postgres/db.js"
import { PostgresBM25AnchorRepo } from "../../repo/postgres/postgresBM25AnchorRepo.js"
import { PostgresMetadataAnchorRepo } from "../../repo/postgres/postgresMetadataAnchorRepo.js"
import { PostgresSourceAnchorRepo } from "../../repo/postgres/postgresSourceAnchorRepo.js"
import { PostgresVectorAnchorRepo } from "../../repo/postgres/postgresVectorAnchorRepo.js"
import { createSchema } from "../../repo/postgres/schema.js"
import { AnchorStoreManager } from "../../seeding/anchorStoreManager.js"
import { BM25StoreManager, MetadataStoreManager, VectorStoreManager } from "../../seeding/indexStoreManagers.js"
import { RagInitialStoreManager } from "../../seeding/ragInitialStoreManager.js"
import { FileExternalSourceRepo } from "./fileExternalSourceRepo.js"

const SOURCE_TYPE = "markdown"
const CHUNK_SIZE = 1000 // characters: about what the default embedding model reads

type ChunkRef = {
    filePath: string
    index: number
}

/** Every chunk of every Markdown file under folder. The key is e.g. "cardiology/a.md#0". */
async function* markdownChunks(folder: string): AsyncGenerator<SourceOf<ChunkRef>> {
    const files = recursiveFileExplorer(folder, /\.(md|markdown)$/i, ({ filePath }) => ({
        sourceTypeKey: SOURCE_TYPE,
        // forward slashes, so that the keys are the same on every system
        sourceKey: relative(folder, filePath).split(sep).join("/"),
    }))

    for await (const file of files) {
        const { sourceTypeKey, sourceKey } = file.getKey()
        const { filePath } = file.getRef()
        for await (const { index, source } of chunker(filePath, CHUNK_SIZE)) {
            const key = { sourceTypeKey, sourceKey: `${sourceKey}#${index}` }
            yield {
                getKey: () => key,
                getSource: () => source,
                getRef: () => ({ filePath, index }),
            }
        }
    }
}

async function openDatabase(): Promise<{ db: Queryable, close: () => Promise<void> }> {
    const connectionString = process.env.DATABASE_URL
    if (connectionString) {
        const pool = new pg.Pool({ connectionString })
        return { db: pool, close: () => pool.end() }
    }

    console.warn("DATABASE_URL is not set: using an in-memory database, nothing is kept")
    const { PGlite } = await import("@electric-sql/pglite")
    const { vector } = await import("@electric-sql/pglite-pgvector")
    const lite = await PGlite.create({ extensions: { vector } })
    const db: Queryable = { query: async (text: string, values?: unknown[]) => await lite.query(text, values) as any }
    return { db, close: () => lite.close() }
}

export async function seed(folder: string, sourceStoreDir: string): Promise<void> {
    const { db, close } = await openDatabase()
    try {
        await createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS }) // safe at every start

        const sources = new PostgresSourceAnchorRepo(db, new FileExternalSourceRepo(sourceStoreDir))
        const embedder = new TransformersEmbedder() // the model is downloaded on first use

        const manager = new RagInitialStoreManager<ChunkRef>(
            // to add LLM context to each chunk, pass a ContentEnricher as the second argument
            new AnchorStoreManager<ChunkRef>(sources),
            [
                new BM25StoreManager(new PostgresBM25AnchorRepo(db)),
                new VectorStoreManager(new PostgresVectorAnchorRepo(db, embedder), embedder),
                new MetadataStoreManager(new PostgresMetadataAnchorRepo(db), (_source, anchor) => {
                    const file = anchor.sourceKey.slice(0, anchor.sourceKey.lastIndexOf("#"))
                    return { file: [file], folder: [posix.dirname(file)] }
                }),
            ],
        )

        const report = await manager.storeAll(markdownChunks(folder))

        console.log(`stored ${report.stored.length} chunks, ${report.failed.length} failures`)
        for (const { key, stage, error } of report.failed) {
            console.error(`${key.sourceKey} (${stage}): ${error instanceof Error ? error.message : error}`)
        }
        if (report.failed.length > 0) {
            process.exitCode = 1
        }
    } finally {
        await close()
    }
}

