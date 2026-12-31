/** The MCP server over the lessons, for mcp.mts (stdio) and serve.mts (HTTP). Importing this file does nothing by itself. */
import { createMcpServer } from "../../nodejs/src/libraries/mcp/index.js"
import { z } from "../../nodejs/src/libraries/mcp/packages.js"
import type { LessonStore } from "./retrieval.mjs"

/**
 * Pipes that the agent reads in its instructions. None is about a question of benchmark/, which would give it away.
 * test/server.test.mts checks that they are valid.
 */
export const EXAMPLES = {
    // "how do spiders catch food, and why does the moon have craters?"
    twoParts: [
        {
            identifier: "merge",
            params: {
                pipes: {
                    tags: [{
                        identifier: "metadata",
                        params: {
                            metadataTuples: [{ key: "tags", value: "spiders" }, { key: "tags", value: "Moon" }, { key: "tags", value: "craters" }],
                            type: "OR", basedOnPrevious: false,
                        },
                    }],
                    keywords: [{ identifier: "bm25", params: { keywords: ["spiders", "web", "moon", "craters"], topK: 20, basedOnPrevious: false } }],
                    meaning1: [{ identifier: "vector", params: { query: "how do spiders catch food", topK: 20, basedOnPrevious: false } }],
                    meaning2: [{ identifier: "vector", params: { query: "why does the moon have craters", topK: 20, basedOnPrevious: false } }],
                },
                merger: { identifier: "rrf" },
                topK: 20,
            },
        },
        { identifier: "rerank", params: { query: "how do spiders catch food, and why does the moon have craters?", minRank: 0, topK: 8 } },
    ],
    // "From the Atmosphere topic only: what is a meteor?"
    limited: [
        { identifier: "metadata", params: { metadataTuples: [{ key: "topic", value: "Atmosphere" }], type: "AND", basedOnPrevious: false } },
        {
            identifier: "merge",
            params: {
                pipes: {
                    tags: [{ identifier: "metadata", params: { metadataTuples: [{ key: "tags", value: "meteor" }], type: "OR", basedOnPrevious: true } }],
                    keywords: [{ identifier: "bm25", params: { keywords: ["meteor", "meteors"], topK: 20, basedOnPrevious: true } }],
                    meaning: [{ identifier: "vector", params: { query: "what is a meteor", topK: 20, basedOnPrevious: true } }],
                },
                merger: { identifier: "rrf" },
                topK: 20,
            },
        },
        { identifier: "rerank", params: { query: "what is a meteor", minRank: 0, topK: 8 } },
    ],
}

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

To search, send ONE "pipe" of the shape below, with your own words in it. Do not look anything up first: a tag or keyword that is
not stored finds nothing, and does no harm.

1. "merge" runs its branches side by side. Always give it these:
   - "metadata": tags that could fit, type "OR".
   - "bm25": lowercase words that a lesson with the answer would use.
   - "vector": one branch for each thing that is asked, as a question of its own.
2. "rerank" puts what they found in order, and keeps the best 8. An empty result means that no lesson is about it.

For "how do spiders catch food, and why does the moon have craters?":
${JSON.stringify({ steps: EXAMPLES.twoParts })}

Only when the question itself limits the level or the topic, filter on that first. Then every branch has basedOnPrevious true, and
the queries leave the limit out. For "From the Atmosphere topic only: what is a meteor?":
${JSON.stringify({ steps: EXAMPLES.limited })}

- Levels: ${levels.join(", ")}.
- Topics: ${topics.join(", ")}.
- If the lessons found do not answer the question, send one more pipe with other words. Then say so: do not answer from memory.
- For any other kind of search, "pipe_guide" explains every step.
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
