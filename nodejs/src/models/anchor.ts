import type { SourceKey } from "./source.js"
/** A number from 0 to 1. The type does not enforce the range. */
export type UnsignedNorm = number
/** A number from -1 to 1. The type does not enforce the range. */
export type SignedNorm = number
export type Vector = number[]
/** "HNSW" searches the index (approximate), "COMPUTE" compares every candidate (exact). */
export type SearchMethod = "HNSW" | "COMPUTE"
export type VectorSearch = {
    query: string
    threshold: SignedNorm // -1 to 1
    topK: number
    method: SearchMethod // the one asked for: "HNSW" may have fallen back to computing
}
export type AND = "AND"
export type OR = "OR"
export type AND_OR = AND | OR

export type TRetrieval = {
    method: string
}



export type AnchorBase<T={}> = SourceKey & {
    anchorId: string
    sourceHash: string // hash source (DB)
    enrichedSource: string // additional data (DB)
    structure: T
}
export type RetrievedAnchorBase<A extends AnchorBase, T extends TRetrieval> = A & {
    retrieval: T
}
export type AnyRetrievedAnchor = RetrievedAnchorBase<AnchorBase, TRetrieval>



export type BM25Map = Record<string, number>
export type Metadata = Record<string, string[]>
export type MetadataTuple = { key: string, value?: string }


export type SearchByID = {
    method: "anchorId"
}


export type SourceAnchor = AnchorBase<{
    source: string
}>
export type RetrievedBaseAnchor = RetrievedAnchorBase<AnchorBase, SearchByID>

export type RetrievedSourceAnchor = RetrievedAnchorBase<SourceAnchor, SearchByID>



export type BM25Anchor = AnchorBase<{
    keywords: BM25Map
}>
export type RetrievedBM25Anchor = RetrievedAnchorBase<BM25Anchor, {
    method: "search:keywords"
    search: string[]
    found: BM25Map
}>

export type MetadataAnchor = AnchorBase<{
    metadata: Metadata
}>
export type RetrievedMetadataAnchor = RetrievedAnchorBase<MetadataAnchor, {
    method: "search:params"
    search: MetadataTuple[]
    found: MetadataTuple[]
}>

export type VectorAnchor = AnchorBase<{
    vector: Vector
}>
export type RetrievedVectorAnchor = RetrievedAnchorBase<VectorAnchor, {
    method: "search:vector"
    search: VectorSearch
    similarity: SignedNorm // -1 to 1
}>

export type GraphVertex = {
    vertexId: string
    toAnchorId: string
    weight: SignedNorm // -1 to 1
    tag: string
    description: string
    descriptionVector: Vector
}

export type GraphAnchor = AnchorBase<{
    vertices: GraphVertex[]
}>
export type RetrievedGraphAnchor = RetrievedAnchorBase<GraphAnchor, {
    method: "search:vector-vertices"
    search: VectorSearch
} | {
    method: "search:tag"
    search: string[]
    type: AND_OR
    found: string[] // the searched tags that the anchor's outgoing connections have
} | {
    method: "traverse:fromAnchorId"
    fromAnchorId: string
} | {
    method: "transverse"
    fromAnchorId: string
    effectiveWeight: SignedNorm // the weights of the connections on the way, multiplied
    depth: number // how many connections that is
}>


export type RankedAnchor = RetrievedAnchorBase<SourceAnchor, {
    method: "rerank"
    query: string
    rank: SignedNorm // -1 to 1
}>


export type RetrievedFusedAnchor = RetrievedAnchorBase<AnchorBase, {
    method: "merge"
    merger: string // identifier of the MergerGenerator
    contributions: { pipeKey: string, rank: number, retrieval: TRetrieval }[]
}>
export type RetrievedDeterminedAnchor = RetrievedAnchorBase<AnchorBase, {
    method: "determined"
}>
