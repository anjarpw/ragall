import type { DatabaseSync } from "node:sqlite"
import type { Embedder, GraphAnchorRepo } from "../../contracts/index.js"
import type { AND_OR, GraphAnchor, GraphVertex, RetrievedGraphAnchor, SearchMethod, SignedNorm } from "../../models/index.js"
import { transverse, type Link } from "../../libraries/graph/index.js"
import { findAnchorRow, listAnchorRows, toAnchorBase } from "./anchorRow.js"
import { all, atomically, jsonList, violatedConstraint } from "./db.js"
import { mostSimilar, parseVector, toBlob, toFloats } from "./vector.js"

type VertexRow = {
    vertex_id: string
    from_anchor_id: string
    to_anchor_id: string
    tag: string
    weight: number
    description: string
    description_vector: Uint8Array
}

const DESCRIPTIONS = { table: "graph_vertex_anchors", anchorId: "from_anchor_id", vector: "description_vector" }

/**
 * The graph_vertex_anchors table. Connections are one-way, from from_anchor_id to to_anchor_id:
 * every search, and every returned GraphAnchor, uses an anchor's outgoing connections.
 */
export class SqliteGraphAnchorRepo implements GraphAnchorRepo {
    constructor(private readonly db: DatabaseSync, private readonly embedder: Embedder) { }

    /**
     * Anchors having a connection whose description is similar to the query, by cosine similarity.
     * Best first, an anchor counting as its most similar connection. None below threshold (-1 to 1).
     * Always compares every connection (exact): SQLite has no vector index, so "HNSW" computes too.
     */
    async listByVertexDescription(query: string, threshold: SignedNorm, limit: number, method: SearchMethod, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]> {
        if (whitelistAnchorIds?.length === 0) {
            return []
        }
        const vector = toFloats(await this.embedder.embed(query))
        const hits = mostSimilar(this.db, DESCRIPTIONS, vector, threshold, limit, whitelistAnchorIds)

        return this.load(hits.map(hit => hit.anchorId)).map(anchor => ({
            ...anchor,
            retrieval: { method: "search:vector-vertices", search: { query, threshold, topK: limit, method } },
        }))
    }

    /**
     * "AND" needs every tag, on any of the anchor's connections.
     * Anchors with more of the tags come first, then those with the heavier matching connection.
     */
    async listByVertexTag(tags: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]> {
        const wanted = [...new Set(tags)]
        if (wanted.length === 0 || whitelistAnchorIds?.length === 0) {
            return []
        }

        const hits = all<{ id: string, found: string }>(this.db,
            `SELECT from_anchor_id AS id, json_group_array(DISTINCT tag ORDER BY tag) AS found
            FROM graph_vertex_anchors
            WHERE tag IN (SELECT value FROM json_each(:tags))
                AND (:whitelist IS NULL OR from_anchor_id IN (SELECT value FROM json_each(:whitelist)))
            GROUP BY from_anchor_id
            HAVING COUNT(DISTINCT tag) >= :needed
            ORDER BY COUNT(DISTINCT tag) DESC, MAX(weight) DESC, from_anchor_id`,
            { tags: jsonList(wanted), whitelist: jsonList(whitelistAnchorIds), needed: type === "AND" ? wanted.length : 1 },
        )
        const foundById = new Map(hits.map(hit => [hit.id, JSON.parse(hit.found) as string[]]))

        return this.load([...foundById.keys()]).map(anchor => ({
            ...anchor,
            retrieval: { method: "search:tag", search: wanted, type, found: foundById.get(anchor.anchorId)! },
        }))
    }

    /** The anchor first, then each anchor it points to once, heaviest connection first. Nothing if it does not exist. */
    async getItselfAndItsNeighbors(anchorId: string): Promise<RetrievedGraphAnchor[]> {
        const neighbors = all<{ id: string }>(this.db,
            `SELECT to_anchor_id AS id FROM graph_vertex_anchors
            WHERE from_anchor_id = :anchorId AND to_anchor_id <> :anchorId
            GROUP BY to_anchor_id
            ORDER BY MAX(weight) DESC, to_anchor_id`,
            { anchorId })

        return this.load([anchorId, ...neighbors.map(row => row.id)]).map(anchor => ({
            ...anchor,
            retrieval: { method: "traverse:fromAnchorId", fromAnchorId: anchorId },
        }))
    }

    /**
     * The top other anchors with the highest effective weight, highest first: the weights of the connections on the
     * way, multiplied. Follows connections whose own weight is above threshold (and 0), at most maxDepth in a row.
     * Nothing if the anchor does not exist.
     */
    async transverse(anchorId: string, top: number, maxDepth: number, threshold: SignedNorm): Promise<RetrievedGraphAnchor[]> {
        const reached = await transverse(anchorId, { top, maxDepth, threshold }, id => this.linksFrom(id))
        const anchors = new Map(this.load(reached.map(({ id }) => id)).map(anchor => [anchor.anchorId, anchor]))

        return reached.map(({ id, effectiveWeight, depth }) => ({
            ...anchors.get(id)!,
            retrieval: { method: "transverse", fromAnchorId: anchorId, effectiveWeight, depth },
        }))
    }

    /**
     * Adds connections from the anchor, all of them or none. Fails when a vertexId, or a (target, tag) pair
     * of this anchor, already exists, or when a target does not exist. Returns the anchor with all its connections.
     */
    async appendNewConnections(anchorId: string, vertices: GraphVertex[]): Promise<GraphAnchor> {
        findAnchorRow(this.db, anchorId)

        atomically(this.db, () => {
            const insert = this.db.prepare(
                `INSERT INTO graph_vertex_anchors
                    (vertex_id, from_anchor_id, to_anchor_id, tag, weight, description, description_vector)
                VALUES (:vertexId, :anchorId, :toAnchorId, :tag, :weight, :description, :blob)`)
            for (const { vertexId, toAnchorId, tag, weight, description, descriptionVector } of vertices) {
                const blob = toBlob(descriptionVector)
                try {
                    insert.run({ vertexId, anchorId, toAnchorId, tag, weight, description, blob })
                } catch (error) {
                    const violated = violatedConstraint(error)
                    if (violated === undefined) {
                        throw error
                    }
                    // SQLite does not say which values were wrong
                    const problem = {
                        primaryKey: `the vertexId "${vertexId}" already exists`,
                        unique: `a connection to "${toAnchorId}" with the tag "${tag}" already exists`,
                        foreignKey: `the target anchor "${toAnchorId}" does not exist`,
                    }[violated]
                    throw new Error(`could not add connections to anchor "${anchorId}": ${problem}`, { cause: error })
                }
            }
        })
        return this.loadOne(anchorId)
    }

    /** Removes the anchor's own connections with these ids. Returns the anchor with those that remain. */
    async removeConnections(anchorId: string, vertexIds: string[]): Promise<GraphAnchor> {
        findAnchorRow(this.db, anchorId)
        this.db.prepare(
            `DELETE FROM graph_vertex_anchors
            WHERE from_anchor_id = :anchorId AND vertex_id IN (SELECT value FROM json_each(:vertexIds))`,
        ).run({ anchorId, vertexIds: jsonList(vertexIds) })
        return this.loadOne(anchorId)
    }

    private async linksFrom(anchorId: string): Promise<Link[]> {
        return all<Link>(this.db,
            `SELECT to_anchor_id AS "toId", weight FROM graph_vertex_anchors WHERE from_anchor_id = :anchorId`, { anchorId })
    }

    private loadOne(anchorId: string): GraphAnchor {
        const [anchor] = this.load([anchorId])
        if (!anchor) {
            throw new Error(`anchor "${anchorId}" not found`)
        }
        return anchor
    }

    /** In the order of anchorIds, each with its outgoing connections, heaviest first. Unknown ids are left out. */
    private load(anchorIds: string[]): GraphAnchor[] {
        const verticesById = new Map<string, GraphVertex[]>(anchorIds.map(id => [id, []]))
        const vertices = all<VertexRow>(this.db,
            `SELECT * FROM graph_vertex_anchors WHERE from_anchor_id IN (SELECT value FROM json_each(:ids))
            ORDER BY weight DESC, vertex_id`,
            { ids: jsonList(anchorIds) })
        for (const row of vertices) {
            verticesById.get(row.from_anchor_id)!.push({
                vertexId: row.vertex_id,
                toAnchorId: row.to_anchor_id,
                weight: row.weight,
                tag: row.tag,
                description: row.description,
                descriptionVector: parseVector(row.description_vector),
            })
        }
        return listAnchorRows(this.db, anchorIds).map(row => toAnchorBase(row, { vertices: verticesById.get(row.id)! }))
    }
}
