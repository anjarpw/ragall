import assert from "node:assert/strict"
import { request } from "node:http"
import { describe, it } from "node:test"
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../../src/contracts/repository.js"
import { serveHttp, type HttpServerOptions } from "../../../src/libraries/mcp/httpServer.js"
import { createMcpServer } from "../../../src/libraries/mcp/mcpServer.js"
import { StepCatalog } from "../../../src/libraries/pipe/pipe.js"
import { fakeStep, serializedStep } from "../../helpers.js"

async function withServer(options: HttpServerOptions, use: (url: string) => Promise<void>) {
    const stepCatalog = StepCatalog.create()
    stepCatalog.register("StepGenerator", fakeStep("first", ["a", "b"]).generator)
    const running = await serveHttp(() => createMcpServer({
        stepCatalog,
        bm25AnchorRepo: {} as BM25AnchorRepo,
        metadataAnchorRepo: {} as MetadataAnchorRepo,
    }), { port: 0, ...options })
    try {
        await use(running.url)
    } finally {
        await running.close()
    }
}

async function runPipe(url: string, headers: Record<string, string> = {}): Promise<string[]> {
    const client = new Client({ name: "test", version: "1.0.0" })
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }))
    try {
        const result = await client.callTool({ name: "pipe", arguments: { steps: [serializedStep("first")] } })
        const { anchors } = JSON.parse((result.content as { text: string }[])[0]!.text)
        return anchors.map((x: { anchorId: string }) => x.anchorId)
    } finally {
        await client.close()
    }
}

/** fetch does not let a caller choose the Host header. */
function status(url: string, headers: Record<string, string>): Promise<number> {
    return new Promise((resolve, reject) => {
        const sent = request(url, { method: "POST", headers }, response => {
            response.resume()
            resolve(response.statusCode!)
        })
        sent.once("error", reject)
        sent.end("{}")
    })
}

describe("serveHttp", () => {
    it("runs a pipe, for several clients at once", async () => {
        await withServer({}, async url => {
            assert.deepEqual(await Promise.all([runPipe(url), runPipe(url)]), [["a", "b"], ["a", "b"]])
        })
    })

    it("asks for the token", async () => {
        await withServer({ token: "secret" }, async url => {
            assert.equal(await status(url, {}), 401)
            assert.equal(await status(url, { authorization: "Bearer wrong" }), 401)
            assert.deepEqual(await runPipe(url, { authorization: "Bearer secret" }), ["a", "b"])
        })
    })

    it("refuses other host names and origins, unless they are allowed", async () => {
        await withServer({ allowedHosts: ["tunnel.example"] }, async url => {
            assert.equal(await status(url, { host: "evil.example" }), 403)
            assert.equal(await status(url, { origin: "https://evil.example" }), 403)
            assert.notEqual(await status(url, { host: "tunnel.example" }), 403)
        })
    })

    it("has nothing but the endpoint", async () => {
        await withServer({}, async url => {
            assert.equal(await status(url.replace("/mcp", "/other"), {}), 404)
        })
    })

    it("does not open to other computers without a token, nor take an empty one", async () => {
        const never = () => { throw new Error("not expected") }
        await assert.rejects(serveHttp(never, { host: "0.0.0.0", port: 0 }), /set a token/)
        await assert.rejects(serveHttp(never, { token: "", port: 0 }), /token is empty/)
    })
})
