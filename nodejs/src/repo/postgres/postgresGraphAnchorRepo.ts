import type { Embedder, GraphAnchorRepo } from "../../contracts/index.js"
import type { AND_OR, GraphAnchor, GraphVertex, RetrievedGraphAnchor, SearchMethod, SignedNorm } from "../../models/index.js"
import { transverse, type Link } from "../../libraries/graph/index.js"
import { ANCHOR_COLUMNS, findAnchorRow, toAnchorBase, type AnchorRow } from "./anchorRow.js"
import { constraintError, HNSW_EF_SEARCH, parseVector, toVectorLiteral, type Queryable } from "./db.js"

type VertexJson = Omit<GraphVertex, "descriptionVector"> & { descriptionVector: string }
type GraphRow = AnchorRow & { vertices: VertexJson[] }
type SimilarRow = GraphRow & { similarity: number }

/** An anchor's outgoing connections, for a query where the anchors table is aliased as "a". */
const VERTICES = `(
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'vertexId', v.vertex_id,
        'toAnchorId', v.to_anchor_id,
        'weight', v.weight,
        'tag', v.tag,
        'description', v.description,
        'descriptionVector', v.description_vector::text
    ) ORDER BY v.weight DESC, v.vertex_id), '[]'::jsonb)
    FROM graph_vertex_anchors v WHERE v.from_anchor_id = a.id
) AS vertices`

/**
 * The graph_vertex_anchors table. Connections are one-way, from from_anchor_id to to_anchor_id:
 * every search, and every returned GraphAnchor, uses an anchor's outgoing connections.
 */
export class PostgresGraphAnchorRepo implements GraphAnchorRepo {
    constructor(private readonly db: Queryable, private readonly embedder: Embedder) { }

    /**
     * Anchors having a connection whose description is similar to the query, by cosine similarity.
     * Best first, an anchor counting as its most similar connection. None below threshold (-1 to 1).
     * "COMPUTE" compares every connection (exact). "HNSW" searches the index (approximate), but computes
     * instead with a whitelist, a limit above 40, or when the nearest 40 connections have too few anchors.
     */
    async listByVertexDescription(query: string, threshold: SignedNorm, limit: number, method: SearchMethod, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]> {
        if (whitelistAnchorIds?.length === 0) {
            return []
        }
        const vector = toVectorLiteral(await this.embedder.embed(query))

        let rows: SimilarRow[] | undefined
        if (method === "HNSW" && whitelistAnchorIds === undefined && limit <= HNSW_EF_SEARCH) {
            const nearest = await this.nearest(vector, limit)
            // too few: several of the nearest connections share an anchor, or there are not enough of them
            if (nearest.length === limit) {
                rows = nearest.filter(row => row.similarity >= threshold)
            }
        }
        rows ??= await this.compareAll(vector, threshold, limit, whitelistAnchorIds)

        return rows.map(row => ({
            ...toGraphAnchor(row),
            retrieval: { method: "search:vector-vertices", search: { query, threshold, topK: limit, method } },
        }))
    }

    /** Through the HNSW index: only "ORDER BY <distance> LIMIT" can use it, so the grouping comes after. */
    private nearest(vector: string, limit: number): Promise<SimilarRow[]> {
        return this.searchByDescription(
            `SELECT from_anchor_id, MAX(similarity) AS similarity
            FROM (
                SELECT from_anchor_id, 1 - (description_vector <=> $1::vector) AS similarity
                FROM graph_vertex_anchors
                ORDER BY description_vector <=> $1::vector
                LIMIT $3
            ) near
            GROUP BY from_anchor_id
            ORDER BY similarity DESC, from_anchor_id
            LIMIT $2`,
            [vector, limit, HNSW_EF_SEARCH],
        )
    }

    /** Grouping every connection keeps the index out of it. */
    private compareAll(vector: string, threshold: SignedNorm, limit: number, whitelist?: string[]): Promise<SimilarRow[]> {
        return this.searchByDescription(
            `SELECT from_anchor_id, MAX(1 - (description_vector <=> $1::vector)) AS similarity
            FROM graph_vertex_anchors
            WHERE $4::text[] IS NULL OR from_anchor_id = ANY($4::text[])
            GROUP BY from_anchor_id
            HAVING MAX(1 - (description_vector <=> $1::vector)) >= $2
            ORDER BY similarity DESC, from_anchor_id
            LIMIT $3`,
            [vector, threshold, limit, whitelist ?? null],
        )
    }

    /** Adds the anchor's columns and connections to the hits, best first. */
    private async searchByDescription(hits: string, values: unknown[]): Promise<SimilarRow[]> {
        const { rows } = await this.db.query<SimilarRow>(
            `SELECT ${ANCHOR_COLUMNS}, ${VERTICES}, hit.similarity
            FROM (${hits}) hit
            JOIN anchors a ON a.id = hit.from_anchor_id
            ORDER BY hit.similarity DESC, a.id`,
            values,
        )
        return rows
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

        const { rows } = await this.db.query<GraphRow & { found: string[] }>(
            `SELECT ${ANCHOR_COLUMNS}, ${VERTICES}, hit.found
            FROM (
                SELECT from_anchor_id, array_agg(DISTINCT tag) AS found, MAX(weight) AS weight
                FROM graph_vertex_anchors
                WHERE tag = ANY($1::text[]) AND ($3::text[] IS NULL OR from_anchor_id = ANY($3::text[]))
                GROUP BY from_anchor_id
                HAVING COUNT(DISTINCT tag) >= $2
            ) hit
            JOIN anchors a ON a.id = hit.from_anchor_id
            ORDER BY cardinality(hit.found) DESC, hit.weight DESC, a.id`,
            [wanted, type === "AND" ? wanted.length : 1, whitelistAnchorIds ?? null],
        )

        return rows.map(row => ({
            ...toGraphAnchor(row),
            retrieval: { method: "search:tag", search: wanted, type, found: row.found },
        }))
    }

    /** The anchor first, then each anchor it points to once, heaviest connection first. Nothing if it does not exist. */
    async getItselfAndItsNeighbors(anchorId: string): Promise<RetrievedGraphAnchor[]> {
        const { rows } = await this.db.query<GraphRow>(
            `SELECT ${ANCHOR_COLUMNS}, ${VERTICES}
            FROM (
                SELECT $1::text AS id, 0 AS position, NULL::real AS weight
                UNION ALL
                SELECT to_anchor_id, 1, MAX(weight) FROM graph_vertex_anchors
                WHERE from_anchor_id = $1::text AND to_anchor_id <> $1::text
                GROUP BY to_anchor_id
            ) near
            JOIN anchors a ON a.id = near.id
            ORDER BY near.position, near.weight DESC, a.id`,
            [anchorId],
        )

        return rows.map(row => ({
            ...toGraphAnchor(row),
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
        const anchors = new Map((await this.loadAll(reached.map(({ id }) => id))).map(anchor => [anchor.anchorId, anchor]))

        return reached.map(({ id, effectiveWeight, depth }) => ({
            ...anchors.get(id)!,
            retrieval: { method: "transverse", fromAnchorId: anchorId, effectiveWeight, depth },
        }))
    }

    private async linksFrom(anchorId: string): Promise<Link[]> {
        const { rows } = await this.db.query<Link>(
            `SELECT to_anchor_id AS "toId", weight FROM graph_vertex_anchors WHERE from_anchor_id = $1`, [anchorId])
        return rows
    }

    /**
     * Adds connections from the anchor, all of them or none. Fails when a vertexId, or a (target, tag) pair
     * of this anchor, already exists, or when a target does not exist. Returns the anchor with all its connections.
     */
    async appendNewConnections(anchorId: string, vertices: GraphVertex[]): Promise<GraphAnchor> {
        await findAnchorRow(this.db, anchorId)

        if (vertices.length > 0) {
            try {
                await this.db.query(
                    `INSERT INTO graph_vertex_anchors
                        (vertex_id, from_anchor_id, to_anchor_id, tag, weight, description, description_vector)
                    SELECT t.vertex_id, $1::text, t.to_anchor_id, t.tag, t.weight, t.description, t.description_vector::vector
                    FROM unnest($2::text[], $3::text[], $4::text[], $5::real[], $6::text[], $7::text[])
                        AS t(vertex_id, to_anchor_id, tag, weight, description, description_vector)`,
                    [
                        anchorId,
                        vertices.map(v => v.vertexId),
                        vertices.map(v => v.toAnchorId),
                        vertices.map(v => v.tag),
                        vertices.map(v => v.weight),
                        vertices.map(v => v.description),
                        vertices.map(v => toVectorLiteral(v.descriptionVector)),
                    ],
                )
            } catch (error) {
                throw constraintError(`could not add connections to anchor "${anchorId}"`, error) ?? error
            }
        }
        return this.load(anchorId)
    }

    /** Removes the anchor's own connections with these ids. Returns the anchor with those that remain. */
    async removeConnections(anchorId: string, vertexIds: string[]): Promise<GraphAnchor> {
        await findAnchorRow(this.db, anchorId)
        await this.db.query(
            `DELETE FROM graph_vertex_anchors WHERE from_anchor_id = $1 AND vertex_id = ANY($2::text[])`,
            [anchorId, vertexIds],
        )
        return this.load(anchorId)
    }

    private async load(anchorId: string): Promise<GraphAnchor> {
        const [anchor] = await this.loadAll([anchorId])
        return anchor!
    }

    /** In no particular order. Unknown ids are left out. */
    private async loadAll(anchorIds: string[]): Promise<GraphAnchor[]> {
        if (anchorIds.length === 0) {
            return []
        }
        const { rows } = await this.db.query<GraphRow>(
            `SELECT ${ANCHOR_COLUMNS}, ${VERTICES} FROM anchors a WHERE a.id = ANY($1::text[])`, [anchorIds])
        return rows.map(toGraphAnchor)
    }
}

function toGraphAnchor(row: GraphRow): GraphAnchor {
    return toAnchorBase(row, {
        vertices: row.vertices.map(vertex => ({ ...vertex, descriptionVector: parseVector(vertex.descriptionVector) })),
    })
}
