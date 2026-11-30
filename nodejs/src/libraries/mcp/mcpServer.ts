import { McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"
import type { AnyRetrievedAnchor } from "../../models/anchor.js"
import { serialized } from "../../retrieval/merge.js"
import { Pipe, type PipeResult, type StepCatalog } from "../pipe/pipe.js"

const PIPE_TOOL = "pipe"
const GUIDE_TOOL = "pipe_guide"

export type McpServerConfig = {
    stepCatalog: StepCatalog // register every step and merger before creating the server
    name?: string
    version?: string
}

/**
 * An MCP server over the steps of a StepCatalog, with two tools:
 * "pipe" runs a SerializedStep[], and "pipe_guide" explains how to write one.
 * Connect it to a transport yourself, e.g. with serveStdio.
 */
export function createMcpServer({ stepCatalog, name = "ragall", version = "1.0.0" }: McpServerConfig): McpServer {
    const server = new McpServer({ name, version })
    const guide = stepCatalog.generateProceduralContext(PIPE_TOOL)

    server.registerTool(GUIDE_TOOL, {
        description: `How to write the steps of the "${PIPE_TOOL}" tool, with every available step and merger. Read it first.`,
        annotations: { readOnlyHint: true },
    }, async () => ({ content: [{ type: "text", text: guide }] }))

    server.registerTool(PIPE_TOOL, {
        // some clients cut long descriptions, hence the guide tool too
        description: guide,
        inputSchema: z.object({
            steps: z.array(serialized).min(1).describe("The steps, run in order."),
            initialAnchorIds: z.array(z.string().min(1)).default([]).describe("The anchors given to the first step."),
        }),
        annotations: { readOnlyHint: true },
        // what is thrown here reaches the caller as a tool error, with its message
    }, async ({ steps, initialAnchorIds }) => {
        const pipe = new Pipe(...stepCatalog.parseSteps(steps))
        const result = await pipe.run(initialAnchorIds)
        return { content: [{ type: "text", text: JSON.stringify({ anchors: toAnswer(result) }) }] }
    })

    return server
}

/** The result's anchors in order, each as the last step that retrieved it returned it. */
function toAnswer({ anchorIds, chronologicalRetrievalMap }: PipeResult) {
    return anchorIds.map(id => {
        const { anchorId, sourceTypeKey, sourceKey, structure, retrieval }: AnyRetrievedAnchor =
            chronologicalRetrievalMap[id]!.at(-1)!
        // of the structure only the text is of use to the caller: vectors and keyword counts are not
        const { source } = structure as { source?: string }
        return { anchorId, sourceTypeKey, sourceKey, source, retrieval }
    })
}
