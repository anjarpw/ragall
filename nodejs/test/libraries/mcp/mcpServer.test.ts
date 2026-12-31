import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Client } from "@modelcontextprotocol/client"
import { InMemoryTransport } from "@modelcontextprotocol/server"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../../src/contracts/repository.js"
import { createMcpServer } from "../../../src/libraries/mcp/mcpServer.js"
import { fakeStep, resetCatalog, serializedStep } from "../../helpers.js"

// only the lookups are asked for
const bm25AnchorRepo = {
    getAvailableBM25Keywords: async (substr: string) => Array.from({ length: 201 }, (_, i) => `${substr}${i}`),
} as unknown as BM25AnchorRepo
const metadataAnchorRepo = {
    getAvailableMetadataKeys: async () => ({ file: [], folder: [] }),
    getAvailableMetadata: async (keys?: string[]) => Object.fromEntries((keys ?? ["file", "folder"]).map(key => [key, [`a ${key}`]])),
} as unknown as MetadataAnchorRepo

async function connected(instructions?: string) {
    const stepCatalog = resetCatalog()
    stepCatalog.register("StepGenerator", fakeStep("first", ["a", "b"]).generator)
    stepCatalog.register("StepGenerator", fakeStep("reverse", previous => [...previous].reverse()).generator)

    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await createMcpServer({
        stepCatalog, bm25AnchorRepo, metadataAnchorRepo, ...(instructions === undefined ? {} : { instructions }),
    }).connect(serverSide)
    const client = new Client({ name: "test", version: "1.0.0" })
    await client.connect(clientSide)
    return client
}

function textOf(result: { content?: unknown }): string {
    return (result.content as { text: string }[])[0]!.text
}

describe("createMcpServer", () => {
    it("offers its tools, with a guide that lists the registered steps", async () => {
        const client = await connected()

        const { tools } = await client.listTools()
        assert.deepEqual(tools.map(tool => tool.name).sort(), ["bm25_keywords", "metadata_keys", "metadata_values", "pipe", "pipe_guide"])

        const guide = textOf(await client.callTool({ name: "pipe_guide", arguments: {} }))
        assert.match(guide, /Step "first"/)
        assert.match(guide, /Step "reverse"/)
        await client.close()
    })

    it("runs the steps in order and answers with the last retrieval of each anchor", async () => {
        const client = await connected()

        const result = await client.callTool({
            name: "pipe",
            arguments: { steps: [serializedStep("first"), serializedStep("reverse")] },
        })

        const { anchors, note } = JSON.parse(textOf(result))
        assert.deepEqual(anchors.map((x: { anchorId: string }) => x.anchorId), ["b", "a"])
        assert.match(note, /no text.*rerank/) // these steps load none
        assert.deepEqual(anchors[0].retrieval, { method: "reverse" })
        const trace = result._meta!["ragall/trace"] as { identifier: string, found: number }[]
        assert.deepEqual(trace.map(({ identifier, found }) => [identifier, found]), [["first", 2], ["reverse", 2]])
        await client.close()
    })

    it("lists keywords, at most 200 of them, with the total", async () => {
        const client = await connected()

        const found = JSON.parse(textOf(await client.callTool({ name: "bm25_keywords", arguments: { substr: "x" } })))

        assert.equal(found.keywords.length, 200)
        assert.equal(found.total, 201)
        await client.close()
    })

    it("lists every keyword when no text is given, and continues from an offset", async () => {
        const client = await connected()
        const call = async (args: Record<string, unknown>) =>
            JSON.parse(textOf(await client.callTool({ name: "bm25_keywords", arguments: args })))

        assert.equal((await call({})).total, 201)
        assert.deepEqual(await call({ offset: 200 }), { keywords: ["200"], total: 201 })
        await client.close()
    })

    it("gives the client its instructions", async () => {
        const client = await connected("lessons for children")

        assert.equal(client.getInstructions(), "lessons for children")
        await client.close()
    })

    it("lists metadata keys, and the values of the keys asked for", async () => {
        const client = await connected()
        const call = async (name: string, args: Record<string, unknown> = {}) =>
            JSON.parse(textOf(await client.callTool({ name, arguments: args })))

        assert.deepEqual(await call("metadata_keys"), { keys: ["file", "folder"] })
        assert.deepEqual(await call("metadata_values", { keys: ["folder"] }),
            { metadata: { folder: ["a folder"] }, totals: { folder: 1 } })
        assert.deepEqual(Object.keys((await call("metadata_values")).metadata), ["file", "folder"])
        assert.deepEqual(await call("metadata_values", { keys: ["folder"], offset: 1 }), { metadata: { folder: [] }, totals: { folder: 1 } })
        await client.close()
    })

    it("reports an unknown step as a tool error naming the available ones", async () => {
        const client = await connected()

        const result = await client.callTool({ name: "pipe", arguments: { steps: [serializedStep("nope")] } })

        assert.equal(result.isError, true)
        assert.match(textOf(result), /unknown step "nope"\. Available: first, reverse/)
        await client.close()
    })
})
