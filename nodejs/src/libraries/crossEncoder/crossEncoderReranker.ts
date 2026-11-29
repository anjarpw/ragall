import type { Reranker } from "../../contracts/reranker.js"
import type { RankedAnchor, SignedNorm, SourceAnchor } from "../../models/anchor.js"
import { TransformersCrossEncoder, type CrossEncoder } from "./crossEncoder.js"

/** The text of an anchor that is compared with the query. */
export type AnchorToText = (anchor: SourceAnchor) => string

/** Reranks anchors by scoring each (query, source) pair with a cross-encoder. */
export class CrossEncoderReranker implements Reranker {
    constructor(
        private readonly encoder: CrossEncoder = new TransformersCrossEncoder(),
        private readonly toText: AnchorToText = anchor => anchor.structure.source,
    ) { }

    /** Best first. rank is from -1 to 1: see toSignedNorm. */
    async rerank(query: string, items: SourceAnchor[]): Promise<RankedAnchor[]> {
        if (items.length === 0) {
            return []
        }

        const scores = await this.encoder.score(query, items.map(this.toText))
        return items
            .map((item, i) => ({ item, score: scores[i]! }))
            // sorted by the raw score: very confident ranks can round to the same value
            .sort((a, b) => b.score - a.score)
            .map(({ item, score }) => ({
                ...item,
                retrieval: { method: "rerank", query, rank: toSignedNorm(score) },
            }))
    }
}

/**
 * A raw cross-encoder score (a logit) as -1 to 1, i.e. 2 * sigmoid(score) - 1.
 * 0 means a 50% chance of being relevant, 0.5 means 75%, -0.5 means 25%.
 */
export function toSignedNorm(score: number): SignedNorm {
    return Math.tanh(score / 2)
}
