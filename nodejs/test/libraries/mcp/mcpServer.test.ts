import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Client } from "@modelcontextprotocol/client"
import { InMemoryTransport } from "@modelcontextprotocol/server"
import { createMcpServer } from "../../../src/libraries/mcp/mcpServer.js"
import { fakeStep, resetCatalog, serializedStep } from "../../helpers.js"

async function connected() {
    const stepCatalog = resetCatalog()
    stepCatalog.register("StepGenerator", fakeStep("first", ["a", "b"]).generator)
    stepCatalog.register("StepGenerator", fakeStep("reverse", previous => [...previous].reverse()).generator)

    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await createMcpServer({ stepCatalog }).connect(serverSide)
    const client = new Client({ name: "test", version: "1.0.0" })
    await client.connect(clientSide)
    return client
}

function textOf(result: { content?: unknown }): string {
    return (result.content as { text: string }[])[0]!.text
}

describe("createMcpServer", () => {
    it("offers the pipe and its guide, which lists the registered steps", async () => {
        const client = await connected()

        const { tools } = await client.listTools()
        assert.deepEqual(tools.map(tool => tool.name).sort(), ["pipe", "pipe_guide"])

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

        const { anchors } = JSON.parse(textOf(result))
        assert.deepEqual(anchors.map((x: { anchorId: string }) => x.anchorId), ["b", "a"])
        assert.deepEqual(anchors[0].retrieval, { method: "reverse" })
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
