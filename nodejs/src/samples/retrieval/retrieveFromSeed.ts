/**
 * Searches what the seeding sample stored: vector and keyword search, merged, then reranked.
 *
 *     npm run sample:retrieve -- "<question>" [sourceStoreDir]
 *
 * The database: see ../openDatabase.ts.
 */
import { DEFAULT_EMBEDDER_DIMENSIONS } from "../../libraries/embedder/transformersEmbedder.js"
import { Pipe, type SerializedStep } from "../../libraries/pipe/pipe.js"
import type { RankedAnchor } from "../../models/anchor.js"
import { createSchema } from "../../repo/postgres/schema.js"
import { tokenize } from "../../ingestion/seeding/indexStoreManagers.js"
import { openDatabase } from "../openDatabase.js"
import { registerSteps } from "../registerSteps.js"

/** The pipe as plain data, the same form an LLM would write it in. */
function hybridSearch(query: string): SerializedStep[] {
    const step = (identifier: string, params: Record<string, unknown>) => ({ identifier, description: "", params })

    // tokenized as when seeding, or the keywords would not match
    const keywords = tokenize(query)
    const pipes: Record<string, SerializedStep[]> = {
        meaning: [step("vector", { query, topK: 20, basedOnPrevious: false })],
        keywords: [step("bm25", { keywords, topK: 20, basedOnPrevious: false })],
    }

    return [
        step("merge", { pipes, merger: step("rrf", {}), topK: 20 }),
        step("rerank", { query, topK: 5 }),
    ]
}

export async function retrieve(query: string, sourceStoreDir: string): Promise<void> {
    if (tokenize(query).length === 0) {
        throw new Error("the question needs at least one word or number")
    }

    const { db, close } = await openDatabase()
    try {
        await createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS }) // safe at every start

        const catalog = registerSteps(db, sourceStoreDir)

        const pipe = new Pipe(...catalog.parseSteps(hybridSearch(query)))
        const { anchorIds, chronologicalRetrievalMap } = await pipe.run()

        if (anchorIds.length === 0) {
            console.log("nothing found: has the folder been seeded?")
            return
        }
        anchorIds.forEach((anchorId, i) => {
            // the last retrieval is the rerank step's, which carries the source
            const anchor = chronologicalRetrievalMap[anchorId]!.at(-1) as RankedAnchor
            console.log(`\n${i + 1}. ${anchor.sourceKey} (rank ${anchor.retrieval.rank.toFixed(3)})\n${anchor.structure.source}`)
        })
    } finally {
        await close()
    }
}
