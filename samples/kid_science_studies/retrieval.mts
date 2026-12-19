/** Searches the lessons that migrate.mts stored. Importing this file does nothing by itself. */
import { existsSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { tokenize } from "../../nodejs/src/ingestion/seeding/indexStoreManagers.js"
import { TransformersEmbedder } from "../../nodejs/src/libraries/embedder/transformersEmbedder.js"
import { Pipe, type SerializedStep, type StepCatalog } from "../../nodejs/src/libraries/pipe/pipe.js"
import type { Metadata, MetadataTuple, RankedAnchor } from "../../nodejs/src/models/anchor.js"
import { SqliteBM25AnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteBM25AnchorRepo.js"
import { SqliteGraphAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteGraphAnchorRepo.js"
import { SqliteMetadataAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteMetadataAnchorRepo.js"
import { SqliteSourceAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteSourceAnchorRepo.js"
import { SqliteVectorAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteVectorAnchorRepo.js"
import { registerStepsOver } from "../../nodejs/src/samples/registerSteps.js"
import { LessonSourceRepo } from "./lessons.mjs"

const DATABASE_FILE = join(import.meta.dirname, "ragall.db")
const CANDIDATES = 20 // how many lessons each search gives to the reranker

export type LessonSearch = {
    question: string
    level?: string | undefined // e.g. "grades 1-3"
    topic?: string | undefined // e.g. "Weather"
    topK?: number | undefined
}

export type FoundLesson = {
    anchorId: string
    file: string    // below source/
    title: string
    topic: string
    level: string
    rank: number    // -1 to 1: how well the lesson answers the question
    context: string // written by the LLM when the lesson was stored
    text: string    // the lesson itself, read from source/
    connected: { file: string, title: string, why: string }[]
}

/**
 * The pipeline, as plain data: the same form an LLM writes for the "pipe" tool of the MCP server.
 * Filter by level and topic if asked to, search by meaning and by keywords, merge both, then rerank.
 */
export function lessonPipe({ question, level, topic, topK = 3 }: LessonSearch): SerializedStep[] {
    const step = (identifier: string, params: Record<string, unknown>) => ({ identifier, description: "", params })

    const keywords = tokenize(question) // as when storing, or the keywords would not match
    if (keywords.length === 0) {
        throw new Error("the question needs at least one word or number")
    }

    const filters: MetadataTuple[] = []
    if (level !== undefined) filters.push({ key: "level", value: level })
    if (topic !== undefined) filters.push({ key: "topic", value: topic })
    const basedOnPrevious = filters.length > 0

    const pipes = {
        meaning: [step("vector", { query: question, topK: CANDIDATES, basedOnPrevious })],
        keywords: [step("bm25", { keywords, topK: CANDIDATES, basedOnPrevious })],
    }
    return [
        ...(filters.length > 0 ? [step("metadata", { metadataTuples: filters, type: "AND", basedOnPrevious: false })] : []),
        step("merge", { pipes, merger: step("rrf", {}), topK: CANDIDATES }),
        step("rerank", { query: question, topK }),
    ]
}

/** The stored lessons, opened read-only. Create it once per process: it fills the StepCatalog. */
export class LessonStore {
    readonly stepCatalog: StepCatalog
    readonly bm25AnchorRepo: SqliteBM25AnchorRepo
    readonly metadataAnchorRepo: SqliteMetadataAnchorRepo
    private readonly graphAnchorRepo: SqliteGraphAnchorRepo
    private readonly db: DatabaseSync

    constructor() {
        if (!existsSync(DATABASE_FILE)) {
            throw new Error(`${DATABASE_FILE} does not exist: run "npm run sample:kids" in nodejs/ first`)
        }
        this.db = new DatabaseSync(DATABASE_FILE, { readOnly: true })

        const embedder = new TransformersEmbedder() // the same model as in migrate.mts
        this.bm25AnchorRepo = new SqliteBM25AnchorRepo(this.db)
        this.metadataAnchorRepo = new SqliteMetadataAnchorRepo(this.db)
        this.graphAnchorRepo = new SqliteGraphAnchorRepo(this.db, embedder)
        this.stepCatalog = registerStepsOver({
            sources: new SqliteSourceAnchorRepo(this.db, new LessonSourceRepo()),
            vectors: new SqliteVectorAnchorRepo(this.db, embedder),
            bm25: this.bm25AnchorRepo,
            metadata: this.metadataAnchorRepo,
            graph: this.graphAnchorRepo,
        })
    }

    /** Best first. */
    async find(search: LessonSearch): Promise<FoundLesson[]> {
        const pipe = new Pipe(...this.stepCatalog.parseSteps(lessonPipe(search)))
        const { anchorIds, chronologicalRetrievalMap } = await pipe.run()

        return Promise.all(anchorIds.map(async anchorId => {
            // the last retrieval is the rerank step's, which carries the text
            const anchor = chronologicalRetrievalMap[anchorId]!.at(-1) as RankedAnchor
            const [itself, ...neighbors] = await this.graphAnchorRepo.getItselfAndItsNeighbors(anchorId)
            const metadata = await this.metadataOf([anchorId, ...neighbors.map(neighbor => neighbor.anchorId)])
            const valueOf = (id: string, key: string) => metadata.get(id)?.[key]?.join(", ") ?? ""

            return {
                anchorId,
                file: anchor.sourceKey,
                title: valueOf(anchorId, "title"),
                topic: valueOf(anchorId, "topic"),
                level: valueOf(anchorId, "level"),
                rank: anchor.retrieval.rank,
                context: anchor.enrichedSource,
                text: anchor.structure.source,
                connected: neighbors.map(neighbor => ({
                    file: neighbor.sourceKey,
                    title: valueOf(neighbor.anchorId, "title"),
                    why: itself!.structure.vertices.find(vertex => vertex.toAnchorId === neighbor.anchorId)!.description,
                })),
            }
        }))
    }

    close(): void {
        this.db.close()
    }

    private async metadataOf(anchorIds: string[]): Promise<Map<string, Metadata>> {
        const anchors = await this.metadataAnchorRepo.listByKeyValues([{ key: "title" }], "AND", anchorIds) // all have one
        return new Map(anchors.map(anchor => [anchor.anchorId, anchor.structure.metadata]))
    }
}
