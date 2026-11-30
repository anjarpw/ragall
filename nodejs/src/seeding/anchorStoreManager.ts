import { createHash } from "node:crypto"
import type { SourceAnchorRepo } from "../contracts/repository.js"
import type { AnchorBase } from "../models/anchor.js"
import type { ContentEnricher } from "./contentEnricher.js"
import type { SourceOf } from "../ingestion/source.js"
import type { SourceKey } from "../models/source.js"

/** The same source key always gives the same id, so storing again updates instead of duplicating. */
export function anchorIdOf({ sourceTypeKey, sourceKey }: SourceKey): string {
    return createHash("sha256").update(JSON.stringify([sourceTypeKey, sourceKey]), "utf8").digest("hex")
}

export type StoredAnchor = {
    anchor: AnchorBase
    indexSource: string // what the indexers read: the added context, then the original
}

export class AnchorStoreManager<T> {
    constructor(
        private readonly sourceAnchorRepo: SourceAnchorRepo,
        private readonly contentEnricher?: ContentEnricher,
        /** e.g. the document a chunk was cut from. Only used by the enricher. */
        private readonly externalContextOf: (item: SourceOf<T>) => Promise<string> = async () => "",
    ) { }

    async store(item: SourceOf<T>): Promise<StoredAnchor> {
        const key = item.getKey()
        const source = item.getSource()
        const anchorId = anchorIdOf(key)
        const enrichedSource = this.contentEnricher
            ? await this.contentEnricher.enhance(source, await this.externalContextOf(item))
            : ""

        const stored = await this.sourceAnchorRepo.set({
            anchorId,
            sourceTypeKey: key.sourceTypeKey,
            sourceKey: key.sourceKey,
            sourceHash: "", // the repo computes it
            enrichedSource,
            structure: { source },
        })
        if (!stored) {
            throw new Error(`the source "${key.sourceKey}" of type "${key.sourceTypeKey}" was not stored`)
        }

        // throws when the anchor cannot be read back
        const { retrieval: _, ...base } = await this.sourceAnchorRepo.getWithoutSource(anchorId)
        return { anchor: base, indexSource: enrichedSource ? `${enrichedSource}\n\n${source}` : source }
    }
}
