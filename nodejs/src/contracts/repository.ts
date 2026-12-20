import type {
    AND_OR, BM25Anchor, GraphAnchor, GraphVertex, MetadataAnchor, MetadataTuple, RetrievedBM25Anchor,
    RetrievedGraphAnchor, RetrievedMetadataAnchor, RetrievedSourceAnchor, RetrievedVectorAnchor, SourceAnchor,
    SignedNorm, VectorAnchor, RetrievedBaseAnchor, SearchMethod, Metadata,
} from "../models/index.js"

export type BM25Stats = {
    totalChunks: number
    avgLength: number
    docFreq: Record<string, number>
}

/** Where the source text lives, outside the database. sourceKey is free text, e.g. a file name and an offset. */
export interface ExternalSourceRepo {
    /** undefined: there is no such source. */
    get(sourceTypeKey: string, sourceKey: string): Promise<string | undefined>
    /** Several sources of one type at once. key: sourceKey. A key that is missing has no source. */
    list(sourceTypeKey: string, sourceKeys: string[]): Promise<Record<string, string>>
    set(sourceTypeKey: string, sourceKey: string, source: string): Promise<boolean>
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
    /** The stored keywords that contain substr, ignoring case, in order. "" gives all of them. */
    getAvailableBM25Keywords(substr: string): Promise<string[]>
}

export interface MetadataAnchorRepo {
    listByKeyValues(metadataTuples: MetadataTuple[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedMetadataAnchor[]>
    upsert(data: MetadataAnchor): Promise<MetadataAnchor>
    remove(anchorId: string): Promise<MetadataAnchor>
    /** Every stored key, in order, each with an empty list: getAvailableMetadata gives the values. */
    getAvailableMetadataKeys(): Promise<Metadata>
    /** The stored values of the keys, or of every key when keys is left out. Unknown keys are left out. */
    getAvailableMetadata(keys?: string[]): Promise<Metadata>
}

export interface VectorAnchorRepo {
    /** threshold is a similarity from -1 to 1: nothing below it is returned. */
    list(query: string, threshold: SignedNorm, limit: number, method: SearchMethod, whitelistAnchorIds?: string[]): Promise<RetrievedVectorAnchor[]>
    upsert(data: VectorAnchor): Promise<VectorAnchor>
    remove(anchorId: string): Promise<VectorAnchor>
}

export interface GraphAnchorRepo {
    /** threshold is a similarity from -1 to 1: nothing below it is returned. */
    listByVertexDescription(query: string, threshold: SignedNorm, limit: number, method: SearchMethod, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]>
    listByVertexTag(tags: string[], type: AND_OR, whitelistAnchorIds?: string[]): Promise<RetrievedGraphAnchor[]>
    getItselfAndItsNeighbors(anchorId: string): Promise<RetrievedGraphAnchor[]>
    /**
     * The top other anchors with the highest effective weight, highest first: the weights of the connections on the
     * way from anchorId, multiplied. Follows connections whose own weight is above threshold, at most maxDepth in a row.
     */
    transverse(anchorId: string, top: number, maxDepth: number, threshold: SignedNorm): Promise<RetrievedGraphAnchor[]>
    appendNewConnections(anchorId: string, vertices: GraphVertex[]): Promise<GraphAnchor>
    removeConnections(anchorId: string, vertexIds: string[]): Promise<GraphAnchor>
}

