import { createHash } from "node:crypto"
import type { DatabaseSync } from "node:sqlite"
import type { ExternalSourceRepo, SourceAnchorRepo } from "../../contracts/repository.js"
import type { RetrievedBaseAnchor, RetrievedSourceAnchor, SourceAnchor } from "../../models/anchor.js"
import { listAnchorRows, toAnchorBase } from "./anchorRow.js"
import { all, violatedConstraint } from "./db.js"

/** How source_hash is computed: SHA-256 of the UTF-8 text, in hex. The same as in the Postgres version. */
export function hashSource(source: string): string {
    return createHash("sha256").update(source, "utf8").digest("hex")
}

/**
 * The anchors table, with the source text loaded through an ExternalSourceRepo.
 * The text is never stored in SQLite.
 */
export class SqliteSourceAnchorRepo implements SourceAnchorRepo {
    constructor(
        private readonly db: DatabaseSync,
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
        return listAnchorRows(this.db, anchorIds)
            .map(row => ({ ...toAnchorBase(row, {}), retrieval: { method: "anchorId" } }))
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

        // a source key belongs to one anchor, so none is repeated
        const keysByType = new Map<string, string[]>()
        for (const { sourceTypeKey, sourceKey } of anchors) {
            const keys = keysByType.get(sourceTypeKey)
            if (keys) {
                keys.push(sourceKey)
            } else {
                keysByType.set(sourceTypeKey, [sourceKey])
            }
        }

        const sourcesByType = new Map(await Promise.all([...keysByType].map(async ([type, keys]) =>
            [type, await this.external.list(type, keys)] as const)))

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
        this.assertSourceIsFree(anchorId, sourceTypeKey, sourceKey)

        if (!await this.external.set(sourceTypeKey, sourceKey, source)) {
            return false
        }

        try {
            this.db.prepare(
                `INSERT INTO anchors (id, source_type_key, source_key, source_hash, enriched_source)
                VALUES (:anchorId, :sourceTypeKey, :sourceKey, :sourceHash, :enrichedSource)
                ON CONFLICT (id) DO UPDATE SET
                    source_type_key = excluded.source_type_key,
                    source_key = excluded.source_key,
                    source_hash = excluded.source_hash,
                    enriched_source = excluded.enriched_source`,
            ).run({ anchorId, sourceTypeKey, sourceKey, sourceHash: hashSource(source), enrichedSource: enrichedSource || null })
        } catch (error) {
            // another set took the key in the meantime
            if (violatedConstraint(error) === "unique") {
                this.assertSourceIsFree(anchorId, sourceTypeKey, sourceKey)
            }
            throw error
        }
        return true
    }

    private assertSourceIsFree(anchorId: string, sourceTypeKey: string, sourceKey: string): void {
        const [owner] = all<{ id: string }>(this.db,
            "SELECT id FROM anchors WHERE source_type_key = :sourceTypeKey AND source_key = :sourceKey",
            { sourceTypeKey, sourceKey })
        if (owner !== undefined && owner.id !== anchorId) {
            throw new Error(
                `source "${sourceKey}" of type "${sourceTypeKey}" already belongs to anchor "${owner.id}", so it cannot be set for anchor "${anchorId}"`)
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
