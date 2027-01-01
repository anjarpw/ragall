import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../../nodejs/src/contracts/index.js"
import { StepGenerator } from "../../../nodejs/src/libraries/generator/index.js"
import { createMcpServer, serveHttp } from "../../../nodejs/src/libraries/mcp/index.js"
import { z } from "../../../nodejs/src/libraries/mcp/packages.js"
import { StepCatalog } from "../../../nodejs/src/libraries/pipe/index.js"
import type { AnyRetrievedAnchor, SourceAnchor } from "../../../nodejs/src/models/index.js"
import { ask, connect, isSearch } from "../agent.mjs"
import type { Assistant, Chat, ChatRequest } from "../ollama.mjs"
import { OllamaReranker } from "../ollamaReranker.mjs"
import { duration, transcript } from "../transcript.mjs"

const lesson = (name: string) => ({
    anchorId: name, sourceTypeKey: "test", sourceKey: `${name}.md`, sourceHash: "", enrichedSource: "",
    structure: { source: `about ${name}` }, retrieval: { method: "fake" },
})

const NOTE = /without their text/

/** A real server and client, with one step that finds the lessons named in its params. */
async function withClient(use: (client: Awaited<ReturnType<typeof connect>>) => Promise<void>, { withSource = false } = {}) {
    const stepCatalog = StepCatalog.create()
    stepCatalog.register("StepGenerator", new StepGenerator<{ names: string[], bare?: boolean | undefined }>({
        identifier: "find",
        description: "finds",
        availableProps: z.strictObject({ names: z.array(z.string()), bare: z.boolean().optional() }),
        generatePipeStep: params => ({ params, run: async () => params.names.map(name => ({ ...lesson(name), ...(params.bare ? { structure: {} } : {}) })) as unknown as AnyRetrievedAnchor[] }),
    }))
    if (withSource) {
        stepCatalog.register("StepGenerator", new StepGenerator<{ includeSource: boolean }>({
            identifier: "source", description: "loads the text", needsPrevious: true,
            availableProps: z.strictObject({ includeSource: z.boolean() }),
            generatePipeStep: params => ({ params, run: async previous => previous.map(lesson) as AnyRetrievedAnchor[] }),
        }))
    }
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
        return {
            message: { role: "assistant", content: "", ...answers[requests.length - 1] },
            timing: { load: 0, read: 1500, tokensRead: 900, write: 500, tokensWritten: 40 },
        }
    }
    return { chat, requests }
}

const calls = (name: string, args: Record<string, unknown> = {}) => ({ tool_calls: [{ function: { name, arguments: args } }] })
const pipe = (...names: string[]) => calls("pipe", { steps: [{ identifier: "find", params: { names } }] })

describe("ask", () => {
    it("runs the pipes that the model writes, until it answers", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(pipe("birds"), pipe("birds", "seasons"), { content: " They migrate. " })

            const run = await ask(client, "why?", { chat, model: "fake" })

            assert.equal(run.answer, "They migrate.")
            assert.deepEqual(run.files, ["birds.md", "seasons.md"]) // of the last search
            assert.deepEqual(run.steps.map(({ tool }) => tool), ["pipe", "pipe"])
            assert.deepEqual(requests[0]!.tools!.map(tool => tool.function.name), ["pipe"])
            assert.match(JSON.stringify(requests[0]!.messages[0]), /lessons/) // the server's instructions
            assert.match(JSON.stringify(requests[1]!.messages.at(-1)), /about birds/) // what the pipe found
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

    it("counts on the fixed agent being told to search first, as the composing one is", async () => {
        const client = {
            listTools: async () => ({ tools: [{ name: "search_lessons", inputSchema: {} }] }),
        } as unknown as Parameters<typeof ask>[0]
        const { chat, requests } = scripted({ content: "ok" })
        await ask(client, "why?", { chat, model: "fake", kind: "fixed" })
        assert.match(JSON.stringify(requests[0]!.messages[0]), /ALWAYS call .*search_lessons.* before you reply/)
    })

    it("refuses to be the fixed agent on a server without the fixed search", async () => {
        await withClient(async client => {
            await assert.rejects(ask(client, "why?", { chat: scripted().chat, kind: "fixed" }), /--fixed-search/)
        })
    })
})

describe("lessons without their text", () => {
    /** The real step gives the text only when it is asked to. */
    const bare = (...names: string[]) => calls("pipe", { steps: [{ identifier: "find", params: { names, bare: true } }] })

    it("are reported to the model and in the transcript, so that it can search again", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(bare("birds"), pipe("birds"), { content: "ok" })
            const run = await ask(client, "why?", { chat, model: "fake" })

            assert.match(JSON.stringify(requests[1]!.messages.at(-1)), /no text/)
            assert.deepEqual(run.steps.map(({ note }) => note !== undefined), [true, false])
            assert.match(transcript(run), NOTE)
        })
    })

    it("do not end a run that only searches, and lessons with their text do", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(bare("birds"), pipe("birds"), { content: "not asked for" })
            const run = await ask(client, "why?", { chat, model: "fake", searchOnly: true })

            assert.equal(requests.length, 2)
            assert.deepEqual([run.answer, run.files, run.searchOnly], ["", ["birds.md"], true])
        })
    })
})

describe("a pipe that forgot to load the text", () => {
    const bare = calls("pipe", { steps: [{ identifier: "find", params: { names: ["birds"], bare: true } }] })

    it("still gives the model the text in one call, and the transcript tells", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(bare, { content: "ok" })
            const run = await ask(client, "why?", { chat, model: "fake" })

            assert.match(JSON.stringify(requests[1]!.messages.at(-1)), /about birds/)
            assert.equal(run.steps.length, 1)
            assert.match(transcript(run), /1 found, text added by the server/)
        }, { withSource: true })
    })

    it("ends a run that only searches", async () => {
        await withClient(async client => {
            const { chat, requests } = scripted(bare)
            const run = await ask(client, "why?", { chat, model: "fake", searchOnly: true })

            assert.equal(requests.length, 1)
            assert.deepEqual(run.files, ["birds.md"])
        }, { withSource: true })
    })
})

describe("what the model read", () => {
    it("is in the transcript before the answer, each lesson once", async () => {
        await withClient(async client => {
            const run = await ask(client, "why?", { chat: scripted(pipe("birds"), pipe("birds", "seasons"), { content: "ok" }).chat, model: "fake" })

            assert.deepEqual(run.steps[0]!.context, [{ file: "birds.md", text: "about birds" }])
            const text = transcript(run)
            assert.equal(text.split("> about birds").length, 2)
            assert.match(text, /### 2\. seasons\.md\n\nFrom call 2, not reranked\.\n\n> about seasons\n\n## Its answer\n\nok/)
        })
    })

    it("marks a text that was cut, and says when there was none", async () => {
        await withClient(async client => {
            const long = "x".repeat(21_000)
            const run = await ask(client, "why?", { chat: scripted(pipe("birds", long), { content: "ok" }).chat, model: "fake" })
            assert.deepEqual(run.steps[0]!.context!.map(({ cut }) => cut), [undefined, true])
            assert.match(transcript(run), /too long/)

            const none = await ask(client, "why?", { chat: scripted({ content: "ok" }).chat, model: "fake" })
            assert.match(transcript(none), /No text of any lesson/)
        })
    })
})

describe("the times", () => {
    it("are recorded for each turn, each call, and each step of a pipe", async () => {
        await withClient(async client => {
            const run = await ask(client, "why?", { chat: scripted(pipe("birds"), { content: "ok" }).chat, model: "fake" })

            assert.deepEqual(run.turns.map(({ calls }) => calls), [["pipe"], []])
            assert.deepEqual(run.steps[0]!.trace!.map(({ identifier, found }) => [identifier, found]), [["find", 1]])
            const times = [...run.turns, ...run.steps].map(({ startedAt }) => Date.parse(startedAt))
            assert.ok(times.every(time => !Number.isNaN(time)) && times[0]! <= times[2]! && times[2]! <= times[1]!)

            const text = transcript(run)
            assert.match(text, /\| The model, 2 turns \|/)
            assert.match(text, /\| Retrieval, 1 call \|/)
            assert.match(text, /reads 900 tokens in 1\.5 s, writes 40 in 500 ms/)
            assert.match(text, /\| 2\.1 \| .* `find` \| 1 found/)
        })
    })

    it("are short to read", () => {
        assert.deepEqual([0.4, 12.3, 999, 1500, 65_000].map(duration), ["0 ms", "12 ms", "999 ms", "1.5 s", "65.0 s"])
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
