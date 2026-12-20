/**
 * Searches what the seeding sample stored: vector and keyword search, merged, reranked,
 * then followed by what the results are connected to.
 *
 *     npm run sample:retrieve -- "<question>" [sourceStoreDir]
 *
 * The database: see ../openDatabase.ts.
 */
import { DEFAULT_EMBEDDER_DIMENSIONS } from "../../libraries/embedder/index.js"
import { Pipe, type SerializedStep } from "../../libraries/pipe/index.js"
import type { RankedAnchor, RetrievedSourceAnchor } from "../../models/index.js"
import { createSchema } from "../../repo/postgres/index.js"
import { tokenize } from "../../ingestion/seeding/index.js"
import { openDatabase, registerSteps } from "../index.js"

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
        // after each of them, what it leads to. The seeding sample builds no connections, so add your own first:
        // without any, this step changes nothing
        step("graph:transverse", { topK: 3 }),
        step("source", { includeSource: true }),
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
            const retrieved = chronologicalRetrievalMap[anchorId]!
            // the last retrieval is the source step's
            const { sourceKey, structure } = retrieved.at(-1) as RetrievedSourceAnchor
            // only what the searches found has a rank: the rest was added by its connections
            const ranked = retrieved.find(({ retrieval }) => retrieval.method === "rerank") as RankedAnchor | undefined
            console.log(`\n${i + 1}. ${sourceKey} (${ranked ? `rank ${ranked.retrieval.rank.toFixed(3)}` : "connected"})\n${structure.source}`)
        })
    } finally {
        await close()
    }
}
