/**
 * An MCP server over stdio that searches the lessons. From nodejs/:
 *
 *     npm run --silent sample:kids:mcp
 *
 * "search_lessons" runs the pipeline of retrieval.mts. The tools of createMcpServer are there too, for a client that
 * writes its own pipe. stdout carries the protocol, so log to stderr only (and keep npm's --silent).
 */
import { createMcpServer } from "../../nodejs/src/libraries/mcp/index.js"
import { serveStdio, z } from "../../nodejs/src/libraries/mcp/packages.js"
import { LessonStore } from "./retrieval.mjs"

const store = new LessonStore()
const { level: levels = [], topic: topics = [] } = await store.metadataAnchorRepo.getAvailableMetadata(["level", "topic"])

function createServer() {
    const server = createMcpServer({ ...store, name: "kid-science-studies" })

    server.registerTool("search_lessons", {
        description: `
Finds the science lessons for children that best answer a question, best first, with their full text
and the lessons they lead to most strongly, which have no text here. To read one of those, give its anchorId to the
"pipe" tool: the step "determined", then "source".
Start with this tool: the "pipe" tool is for searches it cannot do.
The rank goes from 1, a clear answer, to -1, unrelated. The best lesson may still be a good answer a little below 0.
`.trim(),
        inputSchema: z.object({
            question: z.string().min(1).describe("In English, e.g. \"why do birds migrate?\""),
            level: z.enum(levels).optional().describe("Only lessons of this level."),
            topic: z.enum(topics).optional().describe("Only lessons of this topic."),
            topK: z.number().int().min(1).max(10).default(3).describe("The most lessons to return."),
        }),
        annotations: { readOnlyHint: true },
    }, async search => ({ content: [{ type: "text", text: JSON.stringify({ lessons: await store.find(search) }) }] }))

    return server
}

const handle = serveStdio(createServer)

// the client closing stdin means it is done with us
process.stdin.once("end", async () => {
    await handle.close()
    store.close()
})
