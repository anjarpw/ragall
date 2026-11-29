import { createHash } from "node:crypto"
import type { ExternalSourceRepo, SourceAnchorRepo } from "../../contracts/repository.js"
import type { RetrievedBaseAnchor, RetrievedSourceAnchor, SourceAnchor } from "../../models/anchor.js"
import { isUniqueViolation, type Queryable } from "./db.js"
import { ANCHOR_SOURCE_UNIQUE } from "./schema.js"

type AnchorRow = {
    id: string
    source_type_key: string
    source_key: string
    source_hash: string
    enriched_source: string | null
}

const COLUMNS = "id, source_type_key, source_key, source_hash, enriched_source"

/** How source_hash is computed: SHA-256 of the UTF-8 text, in hex. */
export function hashSource(source: string): string {
    return createHash("sha256").update(source, "utf8").digest("hex")
}

/**
 * The anchors table, with the source text loaded through an ExternalSourceRepo.
 * The text is never stored in Postgres.
 */
export class PostgresSourceAnchorRepo implements SourceAnchorRepo {
    constructor(
        private readonly db: Queryable,
        private readonly external: ExternalSourceRepo,
        private readonly warn: (message: string) => void = console.warn,
    ) { }

    async getWithoutSource(anchorId: string): Promise<RetrievedBaseAnchor> {
        const [anchor] = await this.listWithoutSource([anchorId])
        if (!anchor) {
            throw new Error(`anchor "${anchorId}" not found`)
        }
        return anchor
    }

    /** In the order of anchorIds. Ids that do not exist are left out. */
    async listWithoutSource(anchorIds: string[]): Promise<RetrievedBaseAnchor[]> {
        if (anchorIds.length === 0) {
            return []
        }
        const { rows } = await this.db.query<AnchorRow>(
            `SELECT ${COLUMNS} FROM anchors WHERE id = ANY($1::text[]) ORDER BY array_position($1::text[], id)`,
            [anchorIds],
        )
        return rows.map(toAnchor)
    }

    async get(anchorId: string): Promise<RetrievedSourceAnchor> {
        const anchor = await this.getWithoutSource(anchorId)
        const source = await this.external.get(anchor.sourceTypeKey, anchor.sourceKey)
        const [withSource] = this.withSource(anchor, source)
        if (!withSource) {
            throw new Error(`the source of anchor "${anchorId}" is missing`)
        }
        return withSource
    }

    /**
     * In the order of anchorIds. Calls the ExternalSourceRepo once per sourceTypeKey.
     * Anchors that do not exist, or whose source is missing, are left out.
     */
    async list(anchorIds: string[]): Promise<RetrievedSourceAnchor[]> {
        const anchors = await this.listWithoutSource(anchorIds)

        const keysByType = new Map<string, Set<string>>()
        for (const anchor of anchors) {
            let keys = keysByType.get(anchor.sourceTypeKey)
            if (!keys) {
                keys = new Set()
                keysByType.set(anchor.sourceTypeKey, keys)
            }
            keys.add(anchor.sourceKey)
        }

        const sourcesByType = new Map(await Promise.all([...keysByType].map(async ([type, keys]) =>
            [type, await this.external.list(type, [...keys])] as const)))

        return anchors.flatMap(anchor => {
            const sources = sourcesByType.get(anchor.sourceTypeKey)!
            const source = Object.hasOwn(sources, anchor.sourceKey) ? sources[anchor.sourceKey] : undefined
            return this.withSource(anchor, source)
        })
    }

    /**
     * Writes the source through the ExternalSourceRepo, then the anchor, with source_hash computed from the source.
     * data.sourceHash is ignored. Fails when the source key already belongs to another anchor.
     */
    async set(data: SourceAnchor): Promise<boolean> {
        const { anchorId, sourceTypeKey, sourceKey, enrichedSource, structure: { source } } = data

        // checked first, so that another anchor's source is never overwritten
        await this.assertSourceIsFree(anchorId, sourceTypeKey, sourceKey)

        if (!await this.external.set(sourceTypeKey, sourceKey, source)) {
            return false
        }

        try {
            await this.db.query(
                `INSERT INTO anchors (${COLUMNS}) VALUES ($1, $2, $3, $4, $5)
                ON CONFLICT (id) DO UPDATE SET
                    source_type_key = EXCLUDED.source_type_key,
                    source_key = EXCLUDED.source_key,
                    source_hash = EXCLUDED.source_hash,
                    enriched_source = EXCLUDED.enriched_source`,
                [anchorId, sourceTypeKey, sourceKey, hashSource(source), enrichedSource || null],
            )
        } catch (error) {
            // another set took the key in the meantime
            if (isUniqueViolation(error, ANCHOR_SOURCE_UNIQUE)) {
                await this.assertSourceIsFree(anchorId, sourceTypeKey, sourceKey)
            }
            throw error
        }
        return true
    }

    private async assertSourceIsFree(anchorId: string, sourceTypeKey: string, sourceKey: string): Promise<void> {
        const { rows } = await this.db.query<{ id: string }>(
            `SELECT id FROM anchors WHERE source_type_key = $1 AND source_key = $2`,
            [sourceTypeKey, sourceKey],
        )
        const owner = rows[0]?.id
        if (owner !== undefined && owner !== anchorId) {
            throw new Error(
                `source "${sourceKey}" of type "${sourceTypeKey}" already belongs to anchor "${owner}", so it cannot be set for anchor "${anchorId}"`)
        }
    }

    /** No source: the anchor is left out. A changed source: a warning, and the anchor is kept. */
    private withSource(anchor: RetrievedBaseAnchor, source: string | undefined): RetrievedSourceAnchor[] {
        const where = `anchor "${anchor.anchorId}" (source "${anchor.sourceKey}" of type "${anchor.sourceTypeKey}")`
        if (source === undefined) {
            this.warn(`${where}: the source is missing, so the anchor is left out`)
            return []
        }
        if (hashSource(source) !== anchor.sourceHash) {
            this.warn(`${where}: the source has changed since it was indexed`)
        }
        return [{ ...anchor, structure: { source } }]
    }
}

function toAnchor(row: AnchorRow): RetrievedBaseAnchor {
    return {
        anchorId: row.id,
        sourceTypeKey: row.source_type_key,
        sourceKey: row.source_key,
        sourceHash: row.source_hash,
        enrichedSource: row.enriched_source ?? "",
        structure: {},
        retrieval: { method: "anchorId" },
    }
}
