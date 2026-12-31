/** The MCP server over the lessons, for mcp.mts (stdio) and serve.mts (HTTP). Importing this file does nothing by itself. */
import { createMcpServer } from "../../nodejs/src/libraries/mcp/index.js"
import { z } from "../../nodejs/src/libraries/mcp/packages.js"
import type { LessonStore } from "./retrieval.mjs"

/**
 * Returns what creates a server, for as many clients as there are.
 *
 * By default the agent has only the tools to compose its own search. withFixedSearch adds "search_lessons", one fixed
 * pipeline that the agent can only fill in. It is there to compare with: see benchmark/.
 */
export async function lessonServerOver(store: LessonStore, { withFixedSearch = false } = {}) {
    const { level: levels = [], topic: topics = [] } = await store.metadataAnchorRepo.getAvailableMetadata(["level", "topic"])

    const instructions = `
Short science lessons for children, in English. One anchor is one whole lesson.
Compose each search for the question at hand with the "pipe" tool, and read "pipe_guide" before the first one.
- Metadata: "level" (${levels.join(", ")}), "topic" (${topics.join(", ")}), "title" and "tags".
  When the question limits the level or the topic, filter on it first, then search with basedOnPrevious true.
- Keywords are lowercase, and match only exactly as stored: look them up with "bm25_keywords".
- Connections lead from a lesson to related ones, all with the tag "connected idea".
- A question about two things may need a search for each, merged.
- End with "rerank", or with "source" and includeSource true: otherwise the lessons come without their text.
- In "rerank", minRank 0 drops the lessons that are not about the question. Then an empty result means there are none.
- If the lessons found do not answer the question, search again differently, then say so. Do not answer from memory.
`.trim()

    return () => {
        const server = createMcpServer({
            stepCatalog: store.stepCatalog,
            bm25AnchorRepo: store.bm25AnchorRepo,
            metadataAnchorRepo: store.metadataAnchorRepo,
            name: "kid-science-studies",
            instructions,
        })
        if (withFixedSearch) {
            server.registerTool("search_lessons", {
                description: `
Finds the lessons that best answer a question, best first, with their text and the lessons they lead to.
Always the same pipeline: filter, search by meaning and by keywords, merge, rerank.
The rank goes from 1, a clear answer, to -1, unrelated.
`.trim(),
                inputSchema: z.object({
                    question: z.string().min(1).describe("In English, e.g. \"why do birds migrate?\""),
                    level: z.enum(levels).optional().describe("Only lessons of this level."),
                    topic: z.enum(topics).optional().describe("Only lessons of this topic."),
                    topK: z.number().int().min(1).max(10).default(5).describe("The most lessons to return."),
                }),
                annotations: { readOnlyHint: true },
            }, async search => ({ content: [{ type: "text", text: JSON.stringify({ lessons: await store.find(search) }) }] }))
        }
        return server
    }
}
