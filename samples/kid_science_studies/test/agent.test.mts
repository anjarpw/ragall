import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../../nodejs/src/contracts/index.js"
import { StepGenerator } from "../../../nodejs/src/libraries/generator/index.js"
import { createMcpServer, serveHttp } from "../../../nodejs/src/libraries/mcp/index.js"
import { z } from "../../../nodejs/src/libraries/mcp/packages.js"
import { StepCatalog } from "../../../nodejs/src/libraries/pipe/index.js"
import type { AnyRetrievedAnchor, SourceAnchor } from "../../../nodejs/src/models/index.js"
import { ask, connect, isSearch, transcript } from "../agent.mjs"
import type { Assistant, Chat, ChatRequest } from "../ollama.mjs"
import { OllamaReranker } from "../ollamaReranker.mjs"

const lesson = (name: string) => ({
    anchorId: name, sourceTypeKey: "test", sourceKey: `${name}.md`, sourceHash: "", enrichedSource: "",
    structure: { source: `about ${name}` }, retrieval: { method: "fake" },
})

/** A real server and client, with one step that finds the lessons named in its params. */
async function withClient(use: (client: Awaited<ReturnType<typeof connect>>) => Promise<void>) {
    const stepCatalog = StepCatalog.create()
    stepCatalog.register("StepGenerator", new StepGenerator<{ names: string[] }>({
        identifier: "find",
        description: "finds",
        availableProps: z.strictObject({ names: z.array(z.string()) }),
        generatePipeStep: params => ({ params, run: async () => params.names.map(lesson) as AnyRetrievedAnchor[] }),
    }))
    const running = await serveHttp(() => createMcpServer({
        stepCatalog, bm25AnchorRepo: {} as BM25AnchorRepo, metadataAnchorRepo: {} as MetadataAnchorRepo, instructions: "lessons",
    }), { port: 0 })
    const client = await connect(running.url)
    try {
        await use(client)
    } finally {
        await client.close()
        await running.close()
    }
}

/** A model that gives these answers in order, and records what it was sent. */
function scripted(...answers: Partial<Assistant>[]) {
    const requests: ChatRequest[] = []
    const chat: Chat = async request => {
        requests.push(structuredClone(request))
        return { role: "assistant", content: "", ...answers[requests.length - 1] }
    }
    return { chat, requests }
}

const calls = (name: string, args: Record<string, unknown> = {}) => ({ tool_calls: [{ function: { name, arguments: args } }] })
const pipe = (...names: string[]) => calls("pipe", { steps: [{ identifier: "find", params: { names } }] })

describe("ask", () => {
    it("runs the pipes that the model writes, until it answers", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(calls("pipe_guide"), pipe("birds"), pipe("birds", "seasons"), { content: " They migrate. " })

            const run = await ask(client, "why?", { chat, model: "fake" })

            assert.equal(run.answer, "They migrate.")
            assert.deepEqual(run.files, ["birds.md", "seasons.md"]) // of the last search
            assert.deepEqual(run.steps.map(({ tool }) => tool), ["pipe_guide", "pipe", "pipe"])
            assert.match(JSON.stringify(requests[0]!.messages[0]), /lessons/) // the server's instructions
            assert.match(JSON.stringify(requests[2]!.messages.at(-1)), /about birds/) // what the pipe found
        })
    })

    it("gives an invalid pipe's error back to the model, and records it", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(calls("pipe", { steps: [{ identifier: "nope" }] }), pipe("birds"), { content: "ok" })

            const run = await ask(client, "why?", { chat, model: "fake" })

            assert.match(run.steps[0]!.error!, /unknown step "nope"/)
            assert.match(JSON.stringify(requests[1]!.messages.at(-1)), /unknown step/)
            assert.deepEqual(run.steps.filter(isSearch).map(({ error }) => error === undefined), [false, true])
        })
    })

    it("keeps the last lessons found when a later search finds none", async () => {
        await withClient(async client => {
            const run = await ask(client, "why?", { chat: scripted(pipe("birds"), pipe(), { content: "ok" }).chat, model: "fake" })
            assert.deepEqual(run.files, ["birds.md"])
        })
    })

    it("stops after its turns, without an answer", async () => {
        await withClient(async client => {
            const run = await ask(client, "why?", { chat: scripted(pipe("a"), pipe("b"), pipe("c")).chat, model: "fake", maxTurns: 2 })
            assert.equal(run.answer, "")
            assert.equal(run.steps.length, 2)
            assert.match(transcript(run), /used all of its turns/)
        })
    })

    it("refuses to be the fixed agent on a server without the fixed search", async () => {
        await withClient(async client => {
            await assert.rejects(ask(client, "why?", { chat: scripted().chat, kind: "fixed" }), /--fixed-search/)
        })
    })
})

describe("OllamaReranker", () => {
    const items = ["low", "high", "same"].map(lesson) as unknown as SourceAnchor[]

    it("turns grades from 0 to 10 into ranks from -1 to 1, best first", async () => {
        const { chat } = scripted({ content: '{"grade":0}' }, { content: '{"grade":10}' }, { content: '{"grade":5}' })
        const ranked = await new OllamaReranker("fake", chat).rerank("q", items)
        assert.deepEqual(ranked.map(({ anchorId, retrieval }) => [anchorId, retrieval.rank]), [["high", 1], ["same", 0], ["low", -1]])
    })

    it("does not accept a grade outside the limits", async () => {
        const { chat } = scripted({ content: '{"grade":11}' })
        await assert.rejects(new OllamaReranker("fake", chat).rerank("q", items), /instead of a grade/)
    })
})
