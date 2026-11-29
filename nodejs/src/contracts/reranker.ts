import type { AnchorBase, RankedAnchor, SourceAnchor } from "../models/anchor.js";

export interface Reranker {
    rerank(query: string, items: SourceAnchor[]): Promise<RankedAnchor[]>
}
