import type {
    AND_OR,
    UnsignedNormalizedNumber,
    RewindableIterator,
    RawChunk,
    BaseChunkRef,
    BM25ChunkRef,
    BM25Stats,
    MetadataChunkRef,
    KeyValueTuple,
    VectorizedChunkRef,
    VectorResult,
    DirectionalGraphVertex,
    ZeroLevelGraphChunkRef,
    OneLevelGraphChunkRef,
    Ranked,
} from "../models.js";

export interface RawChunkAccessor {
    get(rawId: string): Promise<RawChunk>
    list(rawIds: string[]): Promise<RawChunk[]>
    set(rawChunk: RawChunk): Promise<boolean>
    getIterator(): RewindableIterator<RawChunk>
}

export interface BaseChunkRefRepo {
    getById(chunkId: string): Promise<BaseChunkRef>
    getByRawId(rawId: string): Promise<BaseChunkRef>
    listByIds(chunkIds: string[]): Promise<BaseChunkRef[]>
    set(chunkRef: BaseChunkRef): Promise<boolean>
}

export interface BM25ChunkRefRepo {
    listByKeywords(keywords: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<BM25ChunkRef[]>
    upsert(chunkId: string, wordsCount: number, keywords: Map<string, number>): Promise<BM25ChunkRef[]>
    remove(chunkId: string): Promise<boolean>
    getStats(terms: string[]): Promise<BM25Stats>
}

export interface MetadataChunkRefRepo {
    listByKeyValues(KeyValueTuples: KeyValueTuple[], type: AND_OR, whitelistChunkIds?: string[]): Promise<MetadataChunkRef[]>
    appendKeyValues(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
    resetKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
    removeKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
}

export interface VectorizedChunkRepo {
    list(query: string, threshold: UnsignedNormalizedNumber, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<VectorizedChunkRef>[]>
    // Embeds the chunk context (from BaseChunkRef, if any) followed by content
    setWithChunk(chunkId: string, content: string): Promise<VectorizedChunkRef>
}

export interface GraphedChunkRepo {
    listByVertexDescription(query: string, threshold: number, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<ZeroLevelGraphChunkRef>[]>
    listByVertexTag(tags: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<ZeroLevelGraphChunkRef[]>
    getItselfAndItsNeighbors(chunkId: string): Promise<OneLevelGraphChunkRef[]>
    appendNewConnections(chunkId: string, connections: DirectionalGraphVertex<string>[]): Promise<ZeroLevelGraphChunkRef>
    removeConnections(chunkId: string, connectionId: string[]): Promise<ZeroLevelGraphChunkRef>
}

export interface Reranker<T> {
    rerank(query: string, items: T[]): Promise<Ranked<T>[]>
}
