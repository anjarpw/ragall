import type { AND_OR, BM25Anchor, GraphAnchor, GraphVertex, MetadataAnchor, MetadataTuple, RetrievedBM25Anchor, RetrievedGraphAnchor, RetrievedMetadataAnchor, RetrievedSourceAnchor, RetrievedVectorAnchor, SourceAnchor, SignedNorm, VectorAnchor, RetrievedBaseAnchor } from "../models/anchor.js"

export type BM25Stats = {
    totalChunks: number
    avgLength: number
    docFreq: Record<string, number>
}
export interface SourceAnchorRepo {
    get(anchorId: string): Promise<RetrievedSourceAnchor>
    getWithoutSource(anchorId: string): Promise<RetrievedBaseAnchor>
    list(anchorIds: string[]): Promise<RetrievedSourceAnchor[]>
    listWithoutSource(anchorIds: string[]): Promise<RetrievedBaseAnchor[]>
    set(data: SourceAnchor): Promise<boolean>
}


export interface BM25AnchorRepo {
    listByKeywords(keywords: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedBM25Anchor[]>
    upsert(data: BM25Anchor): Promise<BM25Anchor[]>
    remove(anchorId: string): Promise<BM25Anchor>
    getStats(terms: string[]): Promise<BM25Stats>
}

export interface MetadataAnchorRepo {
    listByKeyValues(metadataTuples: MetadataTuple[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedMetadataAnchor[]>
    upsert(data: MetadataAnchor): Promise<MetadataAnchor>
    remove(anchorId: string): Promise<MetadataAnchor>
}

export interface VectorAnchorRepo {
    list(query: string, threshold: SignedNorm, limit: number, whitelistAnchorIds?: string[]): Promise<RetrievedVectorAnchor[]>
    upsert(data: VectorAnchor): Promise<VectorAnchor>
    remove(anchorId: string): Promise<VectorAnchor>
}

export interface GraphAnchorRepo {
    listByVertexDescription(query: string, threshold: SignedNorm, limit: number, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]>
    listByVertexTag(tags: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]>
    getItselfAndItsNeighbors(anchorId: string): Promise<RetrievedGraphAnchor[]>
    appendNewConnections(anchorId: string, vertices: GraphVertex[]): Promise<GraphAnchor>
    removeConnections(anchorId: string, vertexIds: string[]): Promise<GraphAnchor>
}

