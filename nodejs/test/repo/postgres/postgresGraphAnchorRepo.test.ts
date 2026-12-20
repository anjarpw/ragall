import assert from "node:assert/strict"
import { after, before, beforeEach, describe, test } from "node:test"
import type { Embedder } from "../../../src/contracts/embedder.js"
import type { GraphVertex } from "../../../src/models/anchor.js"
import { PostgresGraphAnchorRepo } from "../../../src/repo/postgres/postgresGraphAnchorRepo.js"
import { GraphRetrieval } from "../../../src/retrieval/graphRetrieval.js"
import { build, ids, range } from "../../helpers.js"
import { addAnchors, count, stored, testDatabase, type TestDatabase } from "./testDatabase.js"

const vertex = (vertexId: string, toAnchorId: string, tag: string, weight: number, descriptionVector: number[]): GraphVertex =>
    ({ vertexId, toAnchorId, tag, weight, description: `description of ${vertexId}`, descriptionVector })

describe("PostgresGraphAnchorRepo", () => {
    let database: TestDatabase
    let repo: PostgresGraphAnchorRepo
    let embedded: string[]
    // the query vector is (1, 0, 0) unless the query is "up"
    const embedder: Embedder = {
        embed: async text => {
            embedded.push(text)
            return text === "up" ? [0, 1, 0] : [1, 0, 0]
        },
    }

    before(async () => { database = await testDatabase() })
    after(async () => { await database.close() })
    beforeEach(async () => {
        await database.clear()
        embedded = []
        await addAnchors(database.db, "a", "b", "c", "d")
        repo = new PostgresGraphAnchorRepo(database.db, embedder)
        // a -> b (twice), a -> c;  b -> c;  c -> d
        await repo.appendNewConnections("a", [
            vertex("v1", "b", "cause", 0.5, [1, 0, 0]),
            vertex("v2", "b", "example", 0.25, [0, 1, 0]),
            vertex("v3", "c", "cause", 0.75, [0, 0, 1]),
        ])
        await repo.appendNewConnections("b", [vertex("v4", "c", "example", 1, [1, 1, 0])])
        await repo.appendNewConnections("c", [vertex("v5", "d", "contrast", -0.5, [-1, 0, 0])])
    })

    for (const method of ["COMPUTE", "HNSW"] as const) describe(`listByVertexDescription, ${method}`, () => {
        test("finds anchors by their outgoing connections, best match first", async () => {
            const result = await repo.listByVertexDescription("q", 0.5, 10, method)

            // a has an exact match (1); b's is at 45 degrees (0.707)
            assert.deepEqual(ids(result), ["a", "b"])
            assert.deepEqual(embedded, ["q"])
            assert.deepEqual(result[0]!.retrieval, { method: "search:vector-vertices", search: { query: "q", threshold: 0.5, topK: 10, method } })
        })

        test("includes anchors from threshold up, and negative similarity when asked", async () => {
            assert.deepEqual(ids(await repo.listByVertexDescription("q", 1, 10, method)), ["a"])
            assert.deepEqual(ids(await repo.listByVertexDescription("q", -1, 10, method)), ["a", "b", "c"])
        })

        test("returns at most limit anchors, counting an anchor once", async () => {
            assert.deepEqual(ids(await repo.listByVertexDescription("up", 0, 1, method)), ["a"])
        })

        test("searches only within the whitelist", async () => {
            assert.deepEqual(ids(await repo.listByVertexDescription("q", 0, 10, method, ["b", "d"])), ["b"])
        })

        test("does not embed the query for an empty whitelist", async () => {
            assert.deepEqual(await repo.listByVertexDescription("q", 0, 10, method, []), [])
            assert.deepEqual(embedded, [])
        })

        test("returns each anchor with its outgoing connections, heaviest first", async () => {
            const [a] = await repo.listByVertexDescription("q", 1, 10, method)

            assert.deepEqual(a!.structure.vertices, [
                vertex("v3", "c", "cause", 0.75, [0, 0, 1]),
                vertex("v1", "b", "cause", 0.5, [1, 0, 0]),
                vertex("v2", "b", "example", 0.25, [0, 1, 0]),
            ])
            assert.equal(a!.sourceKey, "a")
        })
    })

    describe("listByVertexDescription through the index", () => {
        const spied = () => {
            const sent: string[] = []
            const spy = new PostgresGraphAnchorRepo({
                query: (text, values) => { sent.push(text); return database.db.query(text, values) },
            }, embedder)
            const used = (part: string) => sent.some(text => text.includes(part))
            return { spy, used }
        }

        test("answers from the nearest connections when they have enough anchors", async () => {
            const { spy, used } = spied()
            assert.deepEqual(ids(await spy.listByVertexDescription("q", -1, 2, "HNSW")), ["a", "b"])

            assert.equal(used("ORDER BY description_vector <=>"), true)
            assert.equal(used("HAVING"), false)
        })

        test("computes instead when the nearest connections have too few anchors", async () => {
            // 40 connections of "d", all nearer than any other anchor's but a's
            await addAnchors(database.db, ...range(40))
            await repo.appendNewConnections("d", range(40).map(id => vertex(`d${id}`, id, "near", 0, [1, 0.01, 0])))
            const { spy, used } = spied()
            await database.db.query("SET enable_seqscan = off")
            try {
                assert.deepEqual(ids(await spy.listByVertexDescription("q", -1, 3, "HNSW")), ["a", "d", "b"])
            } finally {
                await database.db.query("RESET enable_seqscan")
            }
            assert.equal(used("HAVING"), true)
        })

        test("\"COMPUTE\" never uses it", async () => {
            const { spy, used } = spied()
            await spy.listByVertexDescription("q", -1, 2, "COMPUTE")
            assert.equal(used("ORDER BY description_vector <=>"), false)
        })
    })

    describe("listByVertexTag", () => {
        test("\"OR\" finds anchors with any tag: more tags first, then heavier", async () => {
            const result = await repo.listByVertexTag(["cause", "example"], "OR")

            assert.deepEqual(ids(result), ["a", "b"])
            assert.deepEqual(result[1]!.retrieval, { method: "search:tag", search: ["cause", "example"], type: "OR", found: ["example"] })
            assert.deepEqual(ids(await repo.listByVertexTag(["contrast", "example"], "OR")), ["b", "a", "c"])
        })

        test("\"AND\" needs every tag, on any of the anchor's connections", async () => {
            assert.deepEqual(ids(await repo.listByVertexTag(["cause", "example", "cause"], "AND")), ["a"])
            assert.deepEqual(await repo.listByVertexTag(["cause", "contrast"], "AND"), [])
        })

        test("does not follow connections backwards", async () => {
            // only c -> d is "contrast": d is its target, not its owner
            assert.deepEqual(ids(await repo.listByVertexTag(["contrast"], "OR")), ["c"])
        })

        test("searches only within the whitelist", async () => {
            assert.deepEqual(ids(await repo.listByVertexTag(["cause", "example"], "OR", ["b"])), ["b"])
            assert.deepEqual(await repo.listByVertexTag(["cause"], "OR", []), [])
            assert.deepEqual(await repo.listByVertexTag([], "OR"), [])
        })
    })

    describe("getItselfAndItsNeighbors", () => {
        test("returns the anchor, then each anchor it points to once, heaviest first", async () => {
            const result = await repo.getItselfAndItsNeighbors("a")

            assert.deepEqual(ids(result), ["a", "c", "b"])
            for (const anchor of result) {
                assert.deepEqual(anchor.retrieval, { method: "traverse:fromAnchorId", fromAnchorId: "a" })
            }
        })

        test("does not include anchors that point to it", async () => {
            assert.deepEqual(ids(await repo.getItselfAndItsNeighbors("c")), ["c", "d"])
            const [d, ...others] = await repo.getItselfAndItsNeighbors("d")
            assert.deepEqual([d!.anchorId, others.length, d!.structure.vertices], ["d", 0, []])
        })

        test("lists an anchor that points to itself only once", async () => {
            await repo.appendNewConnections("d", [vertex("v6", "d", "self", 1, [1, 0, 0])])
            assert.deepEqual(ids(await repo.getItselfAndItsNeighbors("d")), ["d"])
        })

        test("returns nothing for an anchor that does not exist", async () => {
            assert.deepEqual(await repo.getItselfAndItsNeighbors("zz"), [])
        })
    })

    describe("transverse", () => {
        // a -> c (0.75), a -> b (0.5, and 0.25 by another tag);  b -> c (1);  c -> d (-0.5, and 0.75 from here on)
        beforeEach(async () => {
            await repo.appendNewConnections("c", [vertex("v6", "d", "cause", 0.75, [1, 0, 0])])
        })

        test("finds what the anchor leads to, highest effective weight first", async () => {
            const result = await repo.transverse("a", 10, 2, 0)

            assert.deepEqual(ids(result), ["c", "d", "b"])
            assert.deepEqual(result.map(x => x.retrieval), [
                { method: "transverse", fromAnchorId: "a", effectiveWeight: 0.75, depth: 1 },
                { method: "transverse", fromAnchorId: "a", effectiveWeight: 0.5625, depth: 2 },
                { method: "transverse", fromAnchorId: "a", effectiveWeight: 0.5, depth: 1 },
            ])
            // each with its own connections
            assert.deepEqual(result[2]!.structure.vertices, [vertex("v4", "c", "example", 1, [1, 1, 0])])
        })

        test("passes on top, maxDepth and threshold", async () => {
            assert.deepEqual(ids(await repo.transverse("a", 2, 2, 0)), ["c", "d"])
            assert.deepEqual(ids(await repo.transverse("a", 10, 1, 0)), ["c", "b"])
            assert.deepEqual(ids(await repo.transverse("a", 10, 2, 0.5)), ["c", "d"])
        })

        test("returns nothing for an anchor that leads nowhere or does not exist", async () => {
            assert.deepEqual(await repo.transverse("d", 10, 2, 0), [])
            assert.deepEqual(await repo.transverse("zz", 10, 2, 0), [])
        })
    })

    describe("appendNewConnections", () => {
        test("returns the anchor with all its connections", async () => {
            const result = await repo.appendNewConnections("d", [vertex("v6", "a", "back", 0.5, [1, 0, 0])])

            assert.deepEqual(result, { ...stored("d"), structure: { vertices: [vertex("v6", "a", "back", 0.5, [1, 0, 0])] } })
        })

        test("with no connections, changes nothing", async () => {
            assert.equal((await repo.appendNewConnections("a", [])).structure.vertices.length, 3)
        })

        test("adds all or none: a repeated (target, tag) fails the whole call", async () => {
            await assert.rejects(
                repo.appendNewConnections("a", [vertex("new", "d", "x", 0, [1, 0, 0]), vertex("again", "b", "cause", 0, [1, 0, 0])]),
                /could not add connections to anchor "a": Key .*already exists/,
            )
            assert.equal(await count(database.db, "graph_vertex_anchors"), 5)
        })

        test("fails on a vertexId already used", async () => {
            await assert.rejects(repo.appendNewConnections("d", [vertex("v1", "a", "x", 0, [1, 0, 0])]), /could not add connections/)
        })

        test("fails when a target does not exist", async () => {
            await assert.rejects(
                repo.appendNewConnections("a", [vertex("v9", "zz", "x", 0, [1, 0, 0])]),
                /could not add connections to anchor "a": Key \(to_anchor_id\)=\(zz\) is not present/,
            )
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(repo.appendNewConnections("zz", []), { message: 'anchor "zz" not found' })
        })

        test("passes on other errors, such as a weight out of range or a wrong vector size", async () => {
            await assert.rejects(repo.appendNewConnections("d", [vertex("v9", "a", "x", 2, [1, 0, 0])]), /check constraint/)
            await assert.rejects(repo.appendNewConnections("d", [vertex("v9", "a", "x", 0, [1, 0])]), /3 dimensions/)
            await assert.rejects(repo.appendNewConnections("d", [vertex("v9", "a", "x", 0, [Number.NaN])]), /only finite numbers/)
        })
    })

    describe("removeConnections", () => {
        test("removes the anchor's connections with those ids, and returns what remains", async () => {
            const result = await repo.removeConnections("a", ["v1", "v3", "nope"])

            assert.deepEqual(result.structure.vertices.map(v => v.vertexId), ["v2"])
            assert.equal(await count(database.db, "graph_vertex_anchors"), 3)
        })

        test("does not remove another anchor's connection", async () => {
            await repo.removeConnections("a", ["v4"])
            assert.equal(await count(database.db, "graph_vertex_anchors"), 5)
        })

        test("fails when the anchor does not exist", async () => {
            await assert.rejects(repo.removeConnections("zz", ["v1"]), { message: 'anchor "zz" not found' })
        })
    })

    test("deleting an anchor deletes the connections from it and to it", async () => {
        await database.db.query("DELETE FROM anchors WHERE id = 'c'")
        // v3 (a -> c), v4 (b -> c) and v5 (c -> d) are gone
        assert.equal(await count(database.db, "graph_vertex_anchors"), 2)
    })

    test("works with the graph steps", async () => {
        const [byDescription, byTag, neighbors] = new GraphRetrieval(repo).getStepGenerators()

        assert.deepEqual(ids(await build(byDescription!, { query: "q", basedOnPrevious: false }).run([])), ["a", "b"])
        assert.deepEqual(ids(await build(byTag!, { tags: ["example"], basedOnPrevious: true }).run(["b", "c"])), ["b"])
        assert.deepEqual(ids(await build(neighbors!, {}).run(["b"])), ["b", "c"])
    })
})
