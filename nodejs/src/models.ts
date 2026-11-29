export type AND_OR = "AND" | "OR"
export type Vector = number[]

export type SignedNormalizedNumber = number // from -1 to 1

export type UnsignedNormalizedNumber = number // from 0 to 1
export type RewindableIterator<T> = AsyncIterator<T> & {
    reset(): Promise<boolean>
    rewindTo(id: string): Promise<boolean>
}

export type RawChunk = {
    rawId: string
    content: string
}

export type BaseChunkRef = {
    chunkId: string
    rawId: string
    contentHashCheck: string
    // Added context for this chunk, kept apart from the original content.
    // Every index (vector, BM25, ...) should put it in front of the content when indexing.
    additionalAppendedContext?: string
}

export type BaseChunk = BaseChunkRef & RawChunk

export type BM25ChunkRef = BaseChunkRef & {
    keywords: Map<string, number>
    wordsCount: number
}

export type BM25Stats = {
    totalChunks: number
    avgLength: number
    docFreq: Record<string, number>
}

export type MetadataChunkRef = BaseChunkRef & {
    metadata: Record<string, string[]>
}

export type KeyValueTuple = { key: string, value: string }

export type VectorizedChunkRef = BaseChunkRef & {
    vector: Vector
}

export type VectorResult<T> = {
    item: T
    cosineValue: UnsignedNormalizedNumber
    query: string
}

export type DirectionalGraphVertex<T> = {
    to: T
    vertexId: string
    weight: SignedNormalizedNumber // normalized weight ranged from -1 to 1
    description: string // example: "this will dig further into the detail on the aftermath of civil war"
    tag: string[]
    vector: Vector // vectorize the description (+ tag)
}




/**
 * NOTE: 
 * Also Cover linked list chunks is basically a graph with only one or two neighbor with tag 'LINKEDLIST:prev' and 'LINKEDLIST:next'
 * Also Cover tree chunks, a graph with neighbors which have tags 'TREE:parent', 'TREE:child', and even we can have short-cut 'TREE:sibling'
 * 
 * For graph, we don't have prefix "GRAPH", the tags are free text, searchable
 *  */
export type GraphChunkRef<T> = BaseChunkRef & {
    neighbors: DirectionalGraphVertex<T>[]
}

export type ZeroLevelGraphChunkRef = GraphChunkRef<BaseChunk>

export type OneLevelGraphChunkRef = GraphChunkRef<GraphChunkRef<BaseChunk>>

export type Ranked<T> = {
    correlation: SignedNormalizedNumber
    item: T
}
