/**
 * Starts the MCP server of mcp.mts, sends it the pipe below, and prints the lessons that come back. From nodejs/:
 *
 *     npm run sample:kids:mcp-demo
 *
 * The pipe is fixed, and no LLM writes or changes it: the same database gives the same lessons every time.
 * The vector and rerank steps use small local models, which are downloaded on first use.
 */
import { join } from "node:path"
import { Client, StdioClientTransport } from "../../nodejs/src/samples/mcp/client.js"

/** What the vector and rerank steps compare the lessons with. */
const QUERY = "Sea creatures in the ocean"
/** Lowercase, and exactly as stored: the "bm25_keywords" tool tells which there are. */
const KEYWORDS = ["ocean", "animal", "habitat", "ecosystem"]
/** Any of these. Specific ones, because metadata matches are not ranked: a broad filter would only add noise. */
const TAGS = ["ocean", "animal", "migration"]

/** The arguments of the "pipe" tool. The "pipe_guide" tool explains every step. */
const PIPE = {
    steps: [
        // 1. three searches in parallel, each over all the lessons, merged into the best 10
        {
            identifier: "merge",
            params: {
                pipes: {
                    metadata: [{
                        identifier: "metadata",
                        params: { metadataTuples: TAGS.map(value => ({ key: "tags", value })), type: "OR", basedOnPrevious: false },
                    }],
                    keywords: [{
                        identifier: "bm25",
                        params: { keywords: KEYWORDS, type: "OR", topK: 10, basedOnPrevious: false },
                    }],
                    meaning: [{
                        identifier: "vector",
                        // COMPUTE: compares every lesson, so the result is exact
                        params: { query: QUERY, topK: 10, method: "COMPUTE", basedOnPrevious: false },
                    }],
                },
                merger: { identifier: "rrf", params: { k: 60 } },
                topK: 10,
            },
        },
        // 2. of those, the 5 that best answer the query
        { identifier: "rerank", params: { query: QUERY, topK: 5 } },
        // 3. after each of the 5, the 2 lessons it leads to most strongly, however far. One found before is not repeated
        { identifier: "graph:transverse", params: { topK: 2, maxDepth: 10, threshold: 0 } },
        // 4. with their text
        { identifier: "source", params: { includeSource: true } },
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
