/** The MCP server over the lessons, for mcp.mts (stdio) and serve.mts (HTTP). Importing this file does nothing by itself. */
import { createMcpServer } from "../../nodejs/src/libraries/mcp/index.js"
import { z } from "../../nodejs/src/libraries/mcp/packages.js"
import type { LessonStore } from "./retrieval.mjs"

/**
 * Pipes that the agent reads in its instructions. None is about a question of benchmark/, which would give it away.
 * test/server.test.mts checks that they are valid.
 */
export const EXAMPLES = {
    // "what is a meteor?"
    onePart: pipelineOf({ tags: ["meteor"], keywords: ["meteor", "meteors", "sky"], questions: ["what is a meteor"], rerank: "what is a meteor" }),
    // "how do spiders catch food, and why does the moon have craters?"
    twoParts: pipelineOf({
        tags: ["spiders", "Moon", "craters"],
        keywords: ["spiders", "web", "moon", "craters"],
        questions: ["how do spiders catch food", "why does the moon have craters"],
        rerank: "how do spiders catch food, and why does the moon have craters",
    }),
    // "Using only lessons for grades 4-6: what is a meteor?"
    limited: pipelineOf({
        limit: { key: "level", value: "grades 4-6" },
        tags: ["meteor"], keywords: ["meteor", "meteors", "sky"], questions: ["what is a meteor"], rerank: "what is a meteor",
    }),
}

type Pipeline = { limit?: { key: string, value: string }, tags: string[], keywords: string[], questions: string[], rerank: string }

/** The one pipeline that the instructions teach. */
function pipelineOf({ limit, tags, keywords, questions, rerank }: Pipeline) {
    const basedOnPrevious = limit !== undefined
    const vectors = questions.map((query, i) => [
        questions.length === 1 ? "vector" : `vector${i + 1}`,
        [{ identifier: "vector", params: { query, topK: 20, basedOnPrevious } }],
    ])
    return [
        ...(limit ? [{ identifier: "metadata", params: { metadataTuples: [limit], type: "AND", basedOnPrevious: false } }] : []),
        {
            identifier: "merge",
            params: {
                pipes: {
                    metadata: [{
                        identifier: "metadata",
                        params: { metadataTuples: tags.map(value => ({ key: "tags", value })), type: "OR", basedOnPrevious },
                    }],
                    bm25: [{ identifier: "bm25", params: { keywords, topK: 20, basedOnPrevious } }],
                    ...Object.fromEntries(vectors),
                },
                merger: { identifier: "rrf" },
                topK: 20,
            },
        },
        { identifier: "rerank", params: { query: rerank, minRank: 0, topK: 8 } },
    ]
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

To search, send ONE "pipe" with two steps, ONE "merge" and then "rerank":
{"steps":[{"identifier":"merge","params":{...}},{"identifier":"rerank","params":{...}}]}
NEVER leave out "rerank": it loads the text of the lessons. "merge" only finds their names, and you cannot answer from names.
Do not look anything up first: a tag or keyword that is not stored finds nothing, and does no harm.

1. "merge" runs searches side by side. In "pipes", each search has a name and a list of its own, with ONE step in it:
   - "metadata": tags that could fit, type "OR".
   - "bm25": single lowercase words that a lesson with the answer would use.
   - "vector": the question. If it asks two things, "vector1" and "vector2", one for each, in the same "merge".
   After "pipes", "merge" also needs "merger": {"identifier":"rrf"}.
2. "rerank" reads what they found, puts it in order, and keeps the best 8 with their text. Its query is the whole question. An empty result means that no lesson is about it.

Example 1: "what is a meteor?"
${JSON.stringify({ steps: EXAMPLES.onePart })}

Example 2, two things asked: "how do spiders catch food, and why does the moon have craters?"
${JSON.stringify({ steps: EXAMPLES.twoParts })}

Example 3, ONLY for a question that itself says which level or topic to use: "Using only lessons for grades 4-6: what is a meteor?"
It begins with a filter, every search has basedOnPrevious true, and the queries leave the limit out.
${JSON.stringify({ steps: EXAMPLES.limited })}

Do not filter on a level or topic that the question does not name, even if one seems to fit: the answer may be in another.
- Values of "level", written exactly so: ${levels.map(level => JSON.stringify(level)).join(", ")}.
- Values of "topic", written exactly so: ${topics.map(topic => JSON.stringify(topic)).join(", ")}.
- If the lessons found do not answer the question, send one more pipe with other words. Then say so: do not answer from memory.
- For any other kind of search, "pipe_guide" explains every step.

Before you send a pipe, check its end: after the "merge" there must be a "rerank".
`.trim()

    return () => {
        const server = createMcpServer({
            stepCatalog: store.stepCatalog,
            bm25AnchorRepo: store.bm25AnchorRepo,
            metadataAnchorRepo: store.metadataAnchorRepo,
            name: "kid-science-studies",
            addedRerankMinRank: 0, // as the instructions teach: what is not about the question is left out
            instructions,
        })
        if (withFixedSearch) {
            server.registerTool("search_lessons", {
                description: `
Finds the lessons that best answer a question, best first, with their text and the lessons they lead to.
Always the same pipeline: filter, search by meaning and by keywords, merge, rerank.
The rank goes from 1, a clear answer, to 0. Lessons that are not about the question are left out, so there may be none.
`.trim(),
                inputSchema: z.object({
                    question: z.string().min(1).describe("In English, e.g. \"why do birds migrate?\""),
                    level: z.enum(levels).optional().describe("Only lessons of this level."),
                    topic: z.enum(topics).optional().describe("Only lessons of this topic."),
                    topK: z.number().int().min(1).max(10).default(8).describe("The most lessons to return."),
                }),
                annotations: { readOnlyHint: true },
            }, async search => ({ content: [{ type: "text", text: JSON.stringify({ lessons: await store.find({ ...search, minRank: 0 }) }) }] }))
        }
        return server
    }
}
