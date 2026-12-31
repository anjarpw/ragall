/** Searches the lessons that migrate.mts stored. Importing this file does nothing by itself. */
import { existsSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { tokenize } from "../../nodejs/src/ingestion/seeding/index.js"
import type { Reranker } from "../../nodejs/src/contracts/index.js"
import { CrossEncoderReranker } from "../../nodejs/src/libraries/crossEncoder/index.js"
import { TransformersEmbedder } from "../../nodejs/src/libraries/embedder/index.js"
import { Pipe, StepCatalog, type PipeResult, type SerializedStep } from "../../nodejs/src/libraries/pipe/index.js"
import type { AnyRetrievedAnchor, Metadata, MetadataTuple, RankedAnchor, RetrievedGraphAnchor } from "../../nodejs/src/models/index.js"
import {
    SqliteBM25AnchorRepo, SqliteGraphAnchorRepo, SqliteMetadataAnchorRepo, SqliteSourceAnchorRepo,
    SqliteVectorAnchorRepo,
} from "../../nodejs/src/repo/sqlite/index.js"
import { registerStepsOver } from "../../nodejs/src/samples/index.js"
import { LessonSourceRepo } from "./lessons.mjs"
import { OllamaReranker } from "./ollamaReranker.mjs"

const DATABASE_FILE = join(import.meta.dirname, "ragall.db")
const CANDIDATES = 20 // how many lessons each search gives to the reranker
const CONNECTED = 5   // how many lessons to add for each one found

/**
 * The cross-encoder's raw score that becomes rank 0, so that a minRank of 0 drops what is not about the question.
 * Measured on these lessons: see "The cutoff of the reranker" in benchmark/RESULTS.md.
 */
export const NEUTRAL_SCORE = -8

export type LessonSearch = {
    question: string
    level?: string | undefined // e.g. "grades 1-3"
    topic?: string | undefined // e.g. "Weather"
    topK?: number | undefined
    minRank?: number | undefined // 0 drops the lessons that are not about the question. Left out, all are kept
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
    connected: ConnectedLesson[] // where it leads: the strongest first, then the nearest
}

export type ConnectedLesson = {
    anchorId: string
    file: string
    title: string
    effectiveWeight: number // the weights of the connections on the way, multiplied
    depth: number           // how many connections that is
    why: string | undefined // what the connection says, when there is a direct one
}

/**
 * The pipeline, as plain data: the same form an LLM writes for the "pipe" tool of the MCP server.
 * Filter by level and topic if asked to, search by meaning and by keywords, merge both, and rerank. Then follow the
 * strongest connections of each lesson that is left: these may be of any level and topic.
 */
export function lessonPipe({ question, level, topic, topK = 3, minRank = -1 }: LessonSearch): SerializedStep[] {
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
        step("rerank", { query: question, topK, minRank }),
        step("graph:transverse", { topK: CONNECTED }),
    ]
}

/** The local cross-encoder, or with RERANKER=ollama the model of OLLAMA_RERANK_MODEL. */
function chosenReranker(): Reranker {
    const name = process.env.RERANKER || "cross-encoder"
    if (name !== "cross-encoder" && name !== "ollama") {
        throw new Error(`RERANKER must be "cross-encoder" or "ollama", got "${name}"`)
    }
    return name === "ollama"
        ? new OllamaReranker(process.env.OLLAMA_RERANK_MODEL || "qwen3:4b-instruct")
        : new CrossEncoderReranker(undefined, undefined, { neutralScore: NEUTRAL_SCORE })
}

/** The stored lessons, opened read-only. It has a StepCatalog of its own, so a process can open other stores too. */
export class LessonStore {
    readonly stepCatalog: StepCatalog
    readonly bm25AnchorRepo: SqliteBM25AnchorRepo
    readonly metadataAnchorRepo: SqliteMetadataAnchorRepo
    private readonly db: DatabaseSync

    constructor() {
        if (!existsSync(DATABASE_FILE)) {
            throw new Error(`${DATABASE_FILE} does not exist: run "npm run sample:kids" in nodejs/ first`)
        }
        this.db = new DatabaseSync(DATABASE_FILE, { readOnly: true })

        const embedder = new TransformersEmbedder() // the same model as in migrate.mts
        this.bm25AnchorRepo = new SqliteBM25AnchorRepo(this.db)
        this.metadataAnchorRepo = new SqliteMetadataAnchorRepo(this.db)
        this.stepCatalog = registerStepsOver({
            sources: new SqliteSourceAnchorRepo(this.db, new LessonSourceRepo()),
            vectors: new SqliteVectorAnchorRepo(this.db, embedder),
            bm25: this.bm25AnchorRepo,
            metadata: this.metadataAnchorRepo,
            graph: new SqliteGraphAnchorRepo(this.db, embedder),
        }, { reranker: chosenReranker(), catalog: StepCatalog.create() })
    }

    run(steps: SerializedStep[]): Promise<PipeResult> {
        return new Pipe(...this.stepCatalog.parseSteps(steps)).run()
    }

    /** Best first. */
    async find(search: LessonSearch): Promise<FoundLesson[]> {
        const { chronologicalRetrievalMap } = await this.run(lessonPipe(search))

        // what each step returned: the last one mixes the lessons found with those they lead to
        const retrieved = Object.values(chronologicalRetrievalMap).flat()
        const found = retrieved.filter(isRanked).sort((a, b) => b.retrieval.rank - a.retrieval.rank)
        const followed = retrieved.filter(isFollowed)
        const metadata = await this.metadataOf(Object.keys(chronologicalRetrievalMap))
        const valueOf = (id: string, key: string) => metadata.get(id)?.[key]?.join(", ") ?? ""

        return found.map(({ anchorId, sourceKey, enrichedSource, structure, retrieval }) => {
            const from = followed.filter(anchor => anchor.retrieval.fromAnchorId === anchorId)
            const connections = from.find(anchor => anchor.anchorId === anchorId)!.structure.vertices
            return {
                anchorId,
                file: sourceKey,
                title: valueOf(anchorId, "title"),
                topic: valueOf(anchorId, "topic"),
                level: valueOf(anchorId, "level"),
                rank: retrieval.rank,
                context: enrichedSource,
                text: structure.source,
                connected: from.flatMap(anchor => anchor.retrieval.method !== "transverse" ? [] : [{
                    anchorId: anchor.anchorId,
                    file: anchor.sourceKey,
                    title: valueOf(anchor.anchorId, "title"),
                    effectiveWeight: anchor.retrieval.effectiveWeight,
                    depth: anchor.retrieval.depth,
                    why: connections.find(vertex => vertex.toAnchorId === anchor.anchorId)?.description,
                }]).sort((a, b) => b.effectiveWeight - a.effectiveWeight || a.depth - b.depth),
            }
        })
    }

    close(): void {
        this.db.close()
    }

    private async metadataOf(anchorIds: string[]): Promise<Map<string, Metadata>> {
        const anchors = await this.metadataAnchorRepo.listByKeyValues([{ key: "title" }], "AND", anchorIds) // all have one
        return new Map(anchors.map(anchor => [anchor.anchorId, anchor.structure.metadata]))
    }
}

/** What the rerank step returned. */
export function isRanked(anchor: AnyRetrievedAnchor): anchor is RankedAnchor {
    return anchor.retrieval.method === "rerank"
}

type FollowedAnchor = RetrievedGraphAnchor & { retrieval: { fromAnchorId: string } }

/** What the graph:transverse step returned: each lesson it started from, and those it reached from there. */
function isFollowed(anchor: AnyRetrievedAnchor): anchor is FollowedAnchor {
    return "fromAnchorId" in anchor.retrieval
}
