import { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../contracts/index.js"
import type { AnyRetrievedAnchor } from "../../models/index.js"
import { serialized } from "../../retrieval/index.js"
import { Pipe, type SerializedStep, traced, type PipeResult, type StepCatalog } from "../pipe/index.js"

/** In the _meta of an answer of "pipe": how long each step took, a StepTrace[]. A client sees it, its model does not. */
export const TRACE_META = "ragall/trace"

const PIPE_TOOL = "pipe"
const GUIDE_TOOL = "pipe_guide"
const KEYWORDS_TOOL = "bm25_keywords"
const METADATA_KEYS_TOOL = "metadata_keys"
const METADATA_TOOL = "metadata_values"

/** The step that loads the text of the anchors it receives. */
const SOURCE_STEP = "source"

/** The step that reads the anchors it receives, and puts the best first. It loads their text too. */
const RERANK_STEP = "rerank"

/** How many anchors are reranked when the pipe itself has no rerank: it is slow. */
const MAX_RERANKED = 50

/** How many anchors get their text when the pipe itself loads none: all of them could flood the caller. */
const MAX_TEXTS_ADDED = 8

/** When the text cannot be added. Without it, an LLM may not notice, and answer from what it knows itself. */
const NO_TEXT = "These anchors have no text, so they cannot answer a question. To get the text, send all the steps again with one more at "
    + "the end: \"rerank\", which also keeps only the best, or \"source\" with includeSource true."

/** The most keywords, or values of one key, in an answer: a large store would flood the caller. */
const MAX_LISTED = 200

export type McpServerConfig = {
    stepCatalog: StepCatalog // register every step and merger before creating the server
    bm25AnchorRepo: BM25AnchorRepo
    metadataAnchorRepo: MetadataAnchorRepo
    name?: string
    version?: string
    /**
     * What the agent should know before its first call: what the content is, what the metadata keys mean, which graph
     * tags there are. The guide explains the steps, not your data.
     */
    instructions?: string
    /**
     * The least rank, from -1 to 1, that an anchor needs when the server adds the "rerank" that a pipe has left out.
     * Left out, all are kept: which rank is good enough depends on your reranker and your content.
     */
    addedRerankMinRank?: number
}

/**
 * An MCP server over the steps of a StepCatalog:
 * "pipe" runs a SerializedStep[], and "pipe_guide" explains how to write one.
 * "bm25_keywords", "metadata_keys" and "metadata_values" tell what there is to search for.
 * Connect it to a transport yourself, e.g. with serveStdio.
 */
export function createMcpServer(config: McpServerConfig): McpServer {
    const { stepCatalog, bm25AnchorRepo, metadataAnchorRepo, name = "ragall", version = "1.0.0", instructions, addedRerankMinRank = -1 } = config
    const server = new McpServer({ name, version }, instructions === undefined ? {} : { instructions })
    const textSteps = stepCatalog.textSteps().map(identifier => JSON.stringify(identifier)).join(" or ")
    const guide = [stepCatalog.generateProceduralContext(PIPE_TOOL), lookupGuide].join("\n\n")

    server.registerTool(GUIDE_TOOL, {
        description: `How to write the steps of the "${PIPE_TOOL}" tool, with every available step and merger. Read it first.`,
        annotations: { readOnlyHint: true },
    }, async () => ({ content: [{ type: "text", text: guide }] }))

    server.registerTool(PIPE_TOOL, {
        // some clients cut long descriptions, hence the guide tool too
        description: guide,
        inputSchema: z.object({
            steps: z.array(serialized).min(1).describe(`The steps, run in order.${textSteps && ` The last one must be ${textSteps}, to load the text.`}`),
            initialAnchorIds: z.array(z.string().min(1)).default([]).describe("The anchors given to the first step."),
        }),
        annotations: { readOnlyHint: true },
        // what is thrown here reaches the caller as a tool error, with its message
    }, async ({ steps, initialAnchorIds }) => {
        const pipe = new Pipe(...stepCatalog.parseSteps(steps))
        const first = steps[0]!.identifier
        if (initialAnchorIds.length === 0 && stepCatalog.get(first)!.needsPrevious) {
            // it would find nothing, which reads as "there is nothing about it"
            throw new Error(`"${first}" cannot be the first step: it only works on anchors that an earlier step of the same pipe found. `
                + "Nothing is kept between calls, so send the steps that search too, before it")
        }
        const { result, steps: trace } = await traced(async () => withText(toAnswer(await pipe.run(initialAnchorIds)), steps))
        return { ...json(result), _meta: { [TRACE_META]: trace } }
    })

    /**
     * An LLM often forgets the last step, which reranks and loads the text. Then it is done here, so that one call is enough.
     * A pipe that ends with "source" has chosen for itself. The note comes first, to be read even when a client cuts the answer.
     */
    async function withText(anchors: AnsweredAnchor[], steps: SerializedStep[]): Promise<{ note?: string, anchors: AnsweredAnchor[] }> {
        if (anchors.length === 0 || steps.at(-1)!.identifier === SOURCE_STEP || anchors.some(({ source }) => source !== undefined)) {
            return { anchors }
        }
        const query = hasStep(steps, RERANK_STEP) ? undefined : searchedFor(steps)
        if (query !== undefined && stepCatalog.get(RERANK_STEP)) {
            const params = { query, minRank: addedRerankMinRank, topK: MAX_TEXTS_ADDED }
            const rerank = new Pipe(...stepCatalog.parseSteps([{ identifier: RERANK_STEP, description: "", params }]))
            const best = toAnswer(await rerank.run(anchors.slice(0, MAX_RERANKED).map(({ anchorId }) => anchorId)))
            return {
                note: `The pipe had no "${RERANK_STEP}", so one was added, for ${JSON.stringify(query)}. `
                    + (best.length > 0 ? `These are the best ${best.length} of ${anchors.length} anchors.` : `None of the ${anchors.length} anchors is about it.`),
                anchors: best,
            }
        }
        if (!stepCatalog.get(SOURCE_STEP)) {
            return { note: NO_TEXT, anchors }
        }
        const best = anchors.slice(0, MAX_TEXTS_ADDED)
        const load = new Pipe(...stepCatalog.parseSteps([{ identifier: SOURCE_STEP, description: "", params: { includeSource: true } }]))
        const texts = new Map(toAnswer(await load.run(best.map(({ anchorId }) => anchorId))).map(({ anchorId, source }) => [anchorId, source]))
        return {
            note: `The pipe loaded no text, so the text of its first ${best.length} anchors, of ${anchors.length}, was added. `
                + "They are not reranked, so some may be about something else.",
            anchors: best.map(anchor => ({ ...anchor, source: texts.get(anchor.anchorId) })),
        }
    }

    server.registerTool(KEYWORDS_TOOL, {
        description: `The stored keywords, in order: those that contain a text, ignoring case, or all of them.
Use them as the "bm25" step's keywords. At most ${MAX_LISTED} at a time: total counts them all, and offset gives the next ones.`,
        inputSchema: z.object({
            substr: z.string().default("").describe("Part of a keyword, e.g. \"fibril\". Leave it out for every keyword."),
            offset: z.number().int().min(0).default(0).describe("How many to skip."),
        }),
        annotations: { readOnlyHint: true },
    }, async ({ substr, offset }) => {
        const keywords = await bm25AnchorRepo.getAvailableBM25Keywords(substr)
        return json({ keywords: keywords.slice(offset, offset + MAX_LISTED), total: keywords.length })
    })

    server.registerTool(METADATA_KEYS_TOOL, {
        description: `The metadata keys that the "metadata" step can filter on.`,
        annotations: { readOnlyHint: true },
    }, async () => json({ keys: Object.keys(await metadataAnchorRepo.getAvailableMetadataKeys()) }))

    server.registerTool(METADATA_TOOL, {
        description: `The values stored under metadata keys, for the "metadata" step.
At most ${MAX_LISTED} of each key at a time: totals counts them all, and offset gives the next ones.`,
        inputSchema: z.object({
            keys: z.array(z.string().min(1)).min(1).optional().describe("Leave it out for every key."),
            offset: z.number().int().min(0).default(0).describe("How many values of each key to skip."),
        }),
        annotations: { readOnlyHint: true },
    }, async ({ keys, offset }) => {
        const found = Object.entries(await metadataAnchorRepo.getAvailableMetadata(keys))
        return json({
            metadata: Object.fromEntries(found.map(([key, values]) => [key, values.slice(offset, offset + MAX_LISTED)])),
            totals: Object.fromEntries(found.map(([key, values]) => [key, values.length])),
        })
    })

    return server
}

const lookupGuide = `
## Finding what to search for

Keywords and metadata match only exactly as stored. One that is not stored finds nothing and does no harm in a "merge", so you
can guess them there. To be sure, look them up:
- ${KEYWORDS_TOOL}(substr, offset): the stored keywords containing a text, or all without one, for the "bm25" step.
- ${METADATA_KEYS_TOOL}(): the metadata keys, then ${METADATA_TOOL}(keys): their values, for the "metadata" step.
`.trim()

function json(value: unknown) {
    return { content: [{ type: "text" as const, text: JSON.stringify(value) }] }
}

/** Every step, with those in the pipes of a "merge". Not those of an "exclude": some of them say what is not wanted. */
function everyStep(steps: SerializedStep[]): SerializedStep[] {
    return steps.flatMap(step => [step, ...(step.identifier === "merge"
        ? Object.values((step.params as { pipes: Record<string, SerializedStep[]> }).pipes).flatMap(everyStep) : [])])
}

function hasStep(steps: SerializedStep[], identifier: string): boolean {
    return everyStep(steps).some(step => step.identifier === identifier)
}

/** What the pipe was looking for, in words: its queries, or else its keywords. Undefined when it has neither, e.g. only a filter. */
function searchedFor(steps: SerializedStep[]): string | undefined {
    const params = everyStep(steps).map(step => step.params ?? {})
    const queries = params.flatMap(({ query }) => typeof query === "string" ? [query] : [])
    const keywords = params.flatMap(({ keywords }) => Array.isArray(keywords) ? keywords.map(String) : [])
    return queries.length > 0 ? [...new Set(queries)].join(", and ")
        : keywords.length > 0 ? [...new Set(keywords)].join(" ")
        : undefined
}

type AnsweredAnchor = Pick<AnyRetrievedAnchor, "anchorId" | "sourceTypeKey" | "sourceKey" | "retrieval"> & { source: string | undefined }

/** The result's anchors in order, each as the last step that retrieved it returned it. */
function toAnswer({ anchorIds, chronologicalRetrievalMap }: PipeResult): AnsweredAnchor[] {
    return anchorIds.map(id => {
        const { anchorId, sourceTypeKey, sourceKey, structure, retrieval }: AnyRetrievedAnchor =
            chronologicalRetrievalMap[id]!.at(-1)!
        // of the structure only the text is of use to the caller: vectors and keyword counts are not
        const { source } = structure as { source?: string }
        return { anchorId, sourceTypeKey, sourceKey, source, retrieval }
    })
}
