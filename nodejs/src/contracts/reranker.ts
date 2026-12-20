import type { AnchorBase, RankedAnchor, SourceAnchor } from "../models/index.js";

export interface Reranker {
    /** Each returned rank is from -1 to 1. */
    rerank(query: string, items: SourceAnchor[]): Promise<RankedAnchor[]>
}
