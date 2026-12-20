import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { transverse, type TransverseOptions } from "../../../src/libraries/graph/transverse.js"

type Graph = Record<string, Record<string, number>> // from -> to -> weight

/** Starts from "s". Gives the ids found with their effective weights, and the ids visited, in order. */
async function walk(graph: Graph, options: Partial<TransverseOptions> = {}) {
    const visited: string[] = []
    const reached = await transverse("s", { top: 10, maxDepth: 10, threshold: 0, ...options }, async id => {
        visited.push(id)
        return Object.entries(graph[id] ?? {}).map(([toId, weight]) => ({ toId, weight }))
    })
    return { reached, visited, found: reached.map(x => `${x.id} ${+x.effectiveWeight.toFixed(4)}`) }
}

describe("transverse", () => {
    test("visits the heaviest unvisited one until the best top are all visited", async () => {
        const { found, visited } = await walk({
            s: { a: 0.7, b: 0.5, c: 0.3, d: 0.1 },
            a: { e: 0.9, f: 0.5, g: 0.3 }, // 0.63, 0.35, 0.21
            e: { h: 1, i: 0.3, j: 0.1 },   // 0.63, 0.189, 0.063
            // never visited: they fall out of the best 5
            c: { tooLate: 1 }, d: { tooLate: 1 }, g: { tooLate: 1 },
        }, { top: 5 })

        assert.deepEqual(found, ["a 0.7", "e 0.63", "h 0.63", "b 0.5", "f 0.35"])
        assert.deepEqual(visited, ["s", "a", "e", "h", "b", "f"])
    })

    test("gives the weight and depth of each", async () => {
        const { reached } = await walk({ s: { a: 0.5 }, a: { b: 0.5 } })
        assert.deepEqual(reached, [{ id: "a", effectiveWeight: 0.5, depth: 1 }, { id: "b", effectiveWeight: 0.25, depth: 2 }])
    })

    test("prefers a strong one far away to a weak neighbor", async () => {
        assert.deepEqual((await walk({ s: { a: 0.9, weak: 0.2 }, a: { b: 0.9 }, b: { c: 0.9 } }, { top: 3 })).found,
            ["a 0.9", "b 0.81", "c 0.729"])
    })

    test("finds fewer than top when there are no more", async () => {
        assert.deepEqual((await walk({ s: { a: 0.5 } }, { top: 5 })).found, ["a 0.5"])
        assert.deepEqual((await walk({}, { top: 5 })).found, [])
    })

    test("goes at most maxDepth deep", async () => {
        const graph = { s: { a: 0.9 }, a: { b: 0.9 }, b: { c: 0.9 } }
        assert.deepEqual((await walk(graph, { maxDepth: 1 })).found, ["a 0.9"])
        assert.deepEqual((await walk(graph, { maxDepth: 2 })).found, ["a 0.9", "b 0.81"])
    })

    test("follows only links above threshold: their own weight counts, not the effective one", async () => {
        const graph = { s: { a: 0.6, equal: 0.5, weak: 0.4 }, a: { b: 0.6 }, weak: { behind: 1 } }
        assert.deepEqual((await walk(graph, { threshold: 0.5 })).found, ["a 0.6", "b 0.36"])
    })

    test("never follows a weight of 0 or less, whatever the threshold", async () => {
        const graph = { s: { zero: 0, negative: -0.9, a: 0.1 }, negative: { b: -0.9 } }
        assert.deepEqual((await walk(graph, { threshold: -1 })).found, ["a 0.1"])
    })

    test("ends in a cycle, and never returns the start", async () => {
        const { found, visited } = await walk({ s: { s: 1, a: 1 }, a: { b: 1 }, b: { a: 1, s: 1 } })
        assert.deepEqual(found, ["a 1", "b 1"])
        assert.deepEqual(visited, ["s", "a", "b"])
    })

    test("keeps the highest effective weight when there are several ways, and counts the id once", async () => {
        // b directly: 0.1, by a: 0.81, and what is behind b counts from there
        const { reached, found } = await walk({ s: { b: 0.1, a: 0.9 }, a: { b: 0.9 }, b: { c: 0.5 } }, { top: 3 })
        assert.deepEqual(found, ["a 0.9", "b 0.81", "c 0.405"])
        assert.equal(reached[1]!.depth, 2)
    })

    test("reaches what is within maxDepth only by a lighter but shorter way", async () => {
        // by a and b, c is already at maxDepth; directly, d is within reach
        const graph = { s: { a: 1, c: 0.5 }, a: { b: 1 }, b: { c: 1 }, c: { d: 1 } }
        assert.deepEqual((await walk(graph, { maxDepth: 3 })).found, ["a 1", "b 1", "c 1", "d 0.5"])
    })

    test("orders equal weights by depth, then by id", async () => {
        assert.deepEqual((await walk({ s: { b: 1, a: 1 }, a: { aa: 1 } })).found, ["a 1", "b 1", "aa 1"])
        assert.deepEqual((await walk({ s: { b: 1, a: 1 }, a: { aa: 1 } }, { top: 1 })).found, ["a 1"])
    })

    test("finds the same as trying every way, on random graphs", async () => {
        let seed = 7
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
        for (let round = 0; round < 200; round++) {
            const ids = ["s", "a", "b", "c", "d", "e", "f"]
            const graph: Graph = Object.fromEntries(ids.map(id =>
                [id, Object.fromEntries(ids.filter(() => random() < 0.35).map(to => [to, Math.ceil(random() * 10) / 10]))]))
            const top = 1 + Math.floor(random() * 6), maxDepth = 1 + Math.floor(random() * 4), threshold = random() < 0.5 ? 0 : 0.3

            const heaviest = new Map<string, number>()
            const tryAll = (id: string, weight: number, depth: number): void => {
                if (id !== "s") heaviest.set(id, Math.max(weight, heaviest.get(id) ?? 0))
                if (depth === maxDepth) return
                for (const [to, own] of Object.entries(graph[id]!)) if (own > threshold) tryAll(to, weight * own, depth + 1)
            }
            tryAll("s", 1, 0)
            const expected = [...heaviest.values()].sort((a, b) => b - a).slice(0, top)

            // the weights: which of several equal ones is taken may differ by rounding
            const { reached } = await walk(graph, { top, maxDepth, threshold })
            assert.deepEqual(reached.map(x => x.effectiveWeight.toFixed(9)), expected.map(x => x.toFixed(9)), JSON.stringify({ graph, top, maxDepth, threshold }))
            for (const x of reached) assert.ok(Math.abs(x.effectiveWeight - heaviest.get(x.id)!) < 1e-9)
        }
    })
})
