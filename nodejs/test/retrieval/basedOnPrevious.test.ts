// The contract shared by every step that searches the database with a whitelist.
import assert from "node:assert/strict"
import { describe, test } from "node:test"
import type { BM25AnchorRepo, GraphAnchorRepo, MetadataAnchorRepo, VectorAnchorRepo } from "../../src/contracts/repository.js"
import type { StepGenerator } from "../../src/libraries/generator/generator.js"
import { BM25Retrieval } from "../../src/retrieval/bm25Retrieval.js"
import { GraphRetrieval } from "../../src/retrieval/graphRetrieval.js"
import { MetadataRetrieval } from "../../src/retrieval/metadataRetrieval.js"
import { VectorRetrieval } from "../../src/retrieval/vectorRetrieval.js"
import { build, ids, recorder } from "../helpers.js"

type Search = (...args: unknown[]) => Promise<unknown>

function graph(identifier: string) {
    return (search: Search): StepGenerator => {
        const repo = { listByVertexDescription: search, listByVertexTag: search } as unknown as GraphAnchorRepo
        return new GraphRetrieval(repo).getStepGenerators().find(g => g.identifier === identifier)!
    }
}

const cases: {
    identifier: string
    params: Record<string, unknown>
    whitelistAt: number // position of whitelistAnchorIds in the repository call
    make: (search: Search) => StepGenerator
}[] = [
    {
        identifier: "vector",
        params: { query: "q" },
        whitelistAt: 4,
        make: search => new VectorRetrieval({ list: search } as unknown as VectorAnchorRepo).getStepGenerator(),
    },
    {
        identifier: "bm25",
        params: { keywords: ["k"] },
        whitelistAt: 2,
        make: search => new BM25Retrieval({
            listByKeywords: search,
            getStats: async () => ({ totalChunks: 1, avgLength: 1, docFreq: {} }),
        } as unknown as BM25AnchorRepo).getStepGenerator(),
    },
    {
        identifier: "metadata",
        params: { metadataTuples: [{ key: "k" }] },
        whitelistAt: 2,
        make: search => new MetadataRetrieval({ listByKeyValues: search } as unknown as MetadataAnchorRepo).getStepGenerator(),
    },
    { identifier: "graph:description", params: { query: "q" }, whitelistAt: 4, make: graph("graph:description") },
    { identifier: "graph:tag", params: { tags: ["t"] }, whitelistAt: 2, make: graph("graph:tag") },
]

for (const c of cases) {
    describe(`${c.identifier}: basedOnPrevious`, () => {
        const setup = () => {
            const search = recorder(["1", "2"], { keywords: { k: 1 } })
            return { ...search, generator: c.make(search.fn) }
        }

        test("is a required param", () => {
            const { generator } = setup()
            assert.equal(generator.paramNames.includes("basedOnPrevious"), true)
            assert.equal(generator.availableProps.safeParse(c.params).success, false)
            assert.equal(generator.availableProps.safeParse({ ...c.params, basedOnPrevious: "yes" }).success, false)
        })

        test("true: searches only within the previous anchors", async () => {
            const { generator, calls } = setup()
            await build(generator, { ...c.params, basedOnPrevious: true }).run(["2", "9"])

            assert.equal(calls.length, 1)
            assert.deepEqual(calls[0]![c.whitelistAt], ["2", "9"])
        })

        test("true with no previous anchors: returns nothing, without searching", async () => {
            const { generator, calls } = setup()
            const result = await build(generator, { ...c.params, basedOnPrevious: true }).run([])

            assert.deepEqual(result, [])
            assert.equal(calls.length, 0)
        })

        test("false: searches everything, even with previous anchors", async () => {
            const { generator, calls } = setup()
            const result = await build(generator, { ...c.params, basedOnPrevious: false }).run(["2", "9"])

            assert.equal(calls.length, 1)
            assert.equal(calls[0]![c.whitelistAt], undefined)
            assert.deepEqual(ids(result), ["1", "2"])
        })

        test("false with no previous anchors: still searches", async () => {
            const { generator, calls } = setup()
            const result = await build(generator, { ...c.params, basedOnPrevious: false }).run([])

            assert.equal(calls.length, 1)
            assert.deepEqual(ids(result), ["1", "2"])
        })
    })
}
