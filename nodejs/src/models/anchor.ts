export type UnsignedNorm = number
export type SignedNorm = number
export type Vector = number[]
export type VectorSearch = {
    query: string
    threshold: UnsignedNorm
    topK: number
}
export type AND = "AND"
export type OR = "OR"
export type AND_OR = AND | OR

export type TRetrieval<T> = (T & {
    method: string
}) | SearchByID



export type AnchorBase<T> = {
    anchorId: string
    sourceTypeKey: string // external type key (DB)
    sourceKey: string // external source (DB)
    sourceHash: string // hash source (DB)
    enrichedSource: string // additional data (DB)
    structure: T
}
export type RetrievedAnchorBase<A extends AnchorBase<any>, T extends TRetrieval<any>> = A & {
    retrieval: T
}


export type BM25Map = Record<string, number>
export type Metadata = Record<string, string[]>
export type MetadataTuple = { key: string, value?: string }


export type SearchByID = {
    method: "anchorId"
}


export type SourceAnchor = AnchorBase<{
    source: string
}>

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
    similarity: UnsignedNorm
}>

export type GraphVertex = {
    vertexId: string
    toAnchorId: string
    weight: SignedNorm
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
    method: "transverse:fromAnchorId"
    fromAnchorId: string
}>


export type RankedAnchor<T extends AnchorBase<any> = AnchorBase<any>> = RetrievedAnchorBase<T, {
    method: "rerank"
    query: string
    rank: SignedNorm
}>

