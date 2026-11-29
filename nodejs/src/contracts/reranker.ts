import type { AnchorBase, RankedAnchor } from "../models/anchor.js";

export interface Reranker<T extends AnchorBase<any>> {
    rerank(query: string, items: T[]): Promise<RankedAnchor<T>[]>
}
