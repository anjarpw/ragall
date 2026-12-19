/**
 * Starts the MCP server of mcp.mts, sends it the pipe below, and prints the lessons that come back. From nodejs/:
 *
 *     npm run sample:kids:mcp-demo
 *
 * The same pipe always gives the same lessons, as long as the database is the same: it filters and counts
 * keywords, and no model is involved.
 */
import { join } from "node:path"
import { Client, StdioClientTransport } from "../../nodejs/src/samples/mcp/client.js"

/** The arguments of the "pipe" tool. Edit them to try something else: the "pipe_guide" tool explains every step. */
const PIPE = {
    steps: [
        // 1. only the lessons of one level
        {
            identifier: "metadata",
            params: { metadataTuples: [{ key: "level", value: "grades 4-6" }], type: "AND", basedOnPrevious: false },
        },
        // 2. of those, the 3 best for these keywords
        {
            identifier: "bm25",
            params: { keywords: ["volcano", "eruption", "magma"], type: "OR", topK: 3, basedOnPrevious: true },
        },
        // 3. with their text
        {
            identifier: "source",
            params: { includeSource: true },
        },
    ],
}

type Answer = { anchors: { sourceKey: string, source: string }[] }

const client = new Client({ name: "mcp-demo", version: "1.0.0" })
await client.connect(new StdioClientTransport({
    command: process.execPath, // node
    args: [
        join(import.meta.dirname, "../../nodejs/node_modules/tsx/dist/cli.mjs"),
        join(import.meta.dirname, "mcp.mts"),
    ],
}))
try {
    console.log(`pipe:\n${JSON.stringify(PIPE, null, 2)}`)

    const result = await client.callTool({ name: "pipe", arguments: PIPE })
    const [content] = result.content
    if (content?.type !== "text") {
        throw new Error("expected a text answer")
    }
    if (result.isError) {
        throw new Error(content.text) // says which step or param is wrong
    }

    const { anchors } = JSON.parse(content.text) as Answer
    console.log(`\n${anchors.length} lessons`)
    anchors.forEach(({ sourceKey, source }, i) => {
        console.log(`\n=== ${i + 1}. ${sourceKey}\n\n${source}`)
    })
} finally {
    await client.close()
}
