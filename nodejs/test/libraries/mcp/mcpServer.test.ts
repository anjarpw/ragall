import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Client } from "@modelcontextprotocol/client"
import { InMemoryTransport } from "@modelcontextprotocol/server"
import { z } from "zod"
import type { BM25AnchorRepo, MetadataAnchorRepo } from "../../../src/contracts/repository.js"
import { createMcpServer } from "../../../src/libraries/mcp/mcpServer.js"
import { StepGenerator } from "../../../src/libraries/generator/index.js"
import { anchor, fakeStep, resetCatalog, serializedStep } from "../../helpers.js"

// only the lookups are asked for
const bm25AnchorRepo = {
    getAvailableBM25Keywords: async (substr: string) => Array.from({ length: 201 }, (_, i) => `${substr}${i}`),
} as unknown as BM25AnchorRepo
const metadataAnchorRepo = {
    getAvailableMetadataKeys: async () => ({ file: [], folder: [] }),
    getAvailableMetadata: async (keys?: string[]) => Object.fromEntries((keys ?? ["file", "folder"]).map(key => [key, [`a ${key}`]])),
} as unknown as MetadataAnchorRepo

/** Loads the text, like the real step, in another order than asked for. */
const sourceStep = () => new StepGenerator<Record<string, unknown>>({
    identifier: "source",
    description: "loads the text",
    needsPrevious: true,
    availableProps: z.record(z.string(), z.unknown()),
    generatePipeStep: params => ({
        params,
        run: async previous => [...previous].reverse().map(id =>
            anchor(id, { method: "source" }, params.includeSource ? { source: `text of ${id}` } : {})),
    }),
})

async function connected(instructions?: string, extraSteps: StepGenerator<any>[] = []) {
    const stepCatalog = resetCatalog()
    stepCatalog.register("StepGenerator", fakeStep("first", ["a", "b"]).generator)
    stepCatalog.register("StepGenerator", fakeStep("reverse", previous => [...previous].reverse()).generator)
    extraSteps.forEach(step => stepCatalog.register("StepGenerator", step))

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

    describe("when the pipe loads no text", () => {
        const many = () => fakeStep("many", Array.from({ length: 20 }, (_, i) => `m${i}`)).generator
        const call = async (steps: object[], more: object = {}) => {
            const client = await connected(undefined, [many(), sourceStep()])
            const result = await client.callTool({ name: "pipe", arguments: { steps, ...more } })
            await client.close()
            return result
        }

        it("adds that of the best 8, in their order and with how they were found", async () => {
            const result = await call([serializedStep("many")])
            const { anchors, note } = JSON.parse(textOf(result))

            assert.deepEqual(anchors.map((x: { source: string }) => x.source), Array.from({ length: 8 }, (_, i) => `text of m${i}`))
            assert.deepEqual(anchors[0].retrieval, { method: "many" })
            assert.match(note, /first 8 anchors, of 20/)
            const trace = result._meta!["ragall/trace"] as { identifier: string }[]
            assert.deepEqual(trace.map(({ identifier }) => identifier), ["many", "source"])
        })

        it("leaves a pipe alone that ends with source, whatever it chose", async () => {
            for (const includeSource of [true, false]) {
                const { anchors, note } = JSON.parse(textOf(await call([serializedStep("many"), { identifier: "source", params: { includeSource } }])))
                assert.equal(anchors.length, 20)
                assert.equal(note, undefined)
                assert.equal(anchors[0].source !== undefined, includeSource)
            }
        })

        it("refuses a first step that has nothing to work on, unless it is given anchors", async () => {
            const steps = [{ identifier: "source", params: { includeSource: true } }]
            const refused = await call(steps)
            assert.equal(refused.isError, true)
            assert.match(textOf(refused), /"source" cannot be the first step/)

            const { anchors } = JSON.parse(textOf(await call(steps, { initialAnchorIds: ["x"] })))
            assert.equal(anchors[0].source, "text of x")
        })
    })

    describe("when the pipe has no rerank", () => {
        const asked: Record<string, unknown>[] = []
        /** Puts the last first. */
        const rerankStep = () => new StepGenerator<Record<string, unknown>>({
            identifier: "rerank", description: "", needsPrevious: true, loadsText: true,
            availableProps: z.record(z.string(), z.unknown()),
            generatePipeStep: params => ({
                params,
                run: async previous => {
                    asked.push({ ...params, given: previous.length })
                    return params.query === "nothing" ? [] : [...previous].reverse().slice(0, params.topK as number)
                        .map(id => anchor(id, { method: "rerank" } as never, { source: `text of ${id}` }))
                },
            }),
        })
        const found = (identifier: string, n: number) => fakeStep(identifier, Array.from({ length: n }, (_, i) => `m${i}`)).generator
        const call = async (...steps: object[]) => {
            asked.length = 0
            const client = await connected(undefined, [found("vector", 20), found("bm25", 60), found("merge", 20), sourceStep(), rerankStep()])
            const result = await client.callTool({ name: "pipe", arguments: { steps } })
            await client.close()
            return JSON.parse(textOf(result))
        }

        it("adds one for the questions that the pipe asked, each once, and answers with the best 8", async () => {
            const ask = (query: string) => [{ identifier: "vector", params: { query } }]
            const { anchors, note } = await call({ identifier: "merge", params: { pipes: { a: ask("why a"), b: ask("why b"), c: ask("why a") } } })

            assert.deepEqual(asked, [{ query: "why a, and why b", minRank: -1, topK: 8, given: 20 }])
            assert.equal(anchors.length, 8)
            assert.equal(anchors[0].source, "text of m19")
            assert.match(note, /no "rerank", so one was added/)
        })

        it("uses the keywords when there is no question, and reranks at most 50", async () => {
            await call({ identifier: "bm25", params: { keywords: ["moon", "crater"] } })
            assert.equal(asked[0]!.query, "moon crater")
            assert.equal(asked[0]!.given, 50)
        })

        it("says so when none is good enough", async () => {
            const { anchors, note } = await call({ identifier: "vector", params: { query: "nothing" } })
            assert.deepEqual(anchors, [])
            assert.match(note, /None of the 20 anchors is about it/)
        })

        it("leaves a pipe alone that has one, or that ends with source", async () => {
            const search = { identifier: "vector", params: { query: "q" } }
            assert.equal((await call(search, { identifier: "rerank", params: { query: "mine", topK: 3 } })).note, undefined)
            assert.deepEqual(asked.map(({ query }) => query), ["mine"])
            assert.equal((await call(search, { identifier: "source", params: { includeSource: false } })).note, undefined)
            assert.deepEqual(asked, [])
        })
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
