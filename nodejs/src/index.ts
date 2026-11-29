import { greet } from "./greet.js";

export type RewindableIterator<T> = AsyncIterator<T> & {
    reset(): Promise<boolean>
    rewindTo(id: string): Promise<boolean>
}


export type RawChunk = {
    rawId: string
    content: string
}

export interface RawChunkAccessor {
    get(rawId: string): Promise<RawChunk>
    list(rawIds: string[]): Promise<RawChunk[]>
    set(rawChunk: RawChunk): Promise<boolean>
    getIterator(): RewindableIterator<RawChunk>
}

export type BaseChunkRef = {
    chunkId: string
    rawId: string
    contentHashCheck: string
}
export type BaseChunk = BaseChunkRef & RawChunk

export interface BaseChunkRefRepo {
    getById(id: string): Promise<BaseChunkRef>
    getByRawId(rawId: string): Promise<BaseChunkRef>
    set(chunkRef: BaseChunkRef): Promise<boolean>
}

export type BM25ChunkRef = BaseChunkRef & {
    keywords: string[]
}

export interface BM25ChunkRefRepo {
    listByKeywords(keywords: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<BM25ChunkRef[]>
    appendKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]>
    resetKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]>
    removeKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]>
}

export type MetadataChunkRef = BaseChunkRef & {
    metadata: Record<string, string[]>
}
export type KeyValueTuple = { key: string, value: string }

export interface MetadataChunkRefRepo {
    listByKeyValues(KeyValueTuples: KeyValueTuple[], type: AND_OR, whitelistChunkIds?: string[]): Promise<MetadataChunkRef[]>
    appendKeyValues(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
    resetKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
    removeKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]>
}



export type Vector = number[]
export type AND_OR = "AND" | "OR"
export type SignedNormalizedNumber = number // from -1 to 1
export type UnsignedNormalizedNumber = number // from 0 to 1
export type VectorizedChunkRef = BaseChunkRef & {
    vector: Vector
}

export type VectorResult<T> = {
    item: T
    cosineValue: UnsignedNormalizedNumber
    query: string
}

export interface VectorizedChunkRepo {
    list(query: string, threshold: UnsignedNormalizedNumber, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<BaseChunkRef>[]>
    setWithChunk(chunkId: string, content: string): Promise<VectorizedChunkRef>
}



type DirectionalGraphVertex<T> = {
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
export interface GraphedChunkRepo {
    listByVertexDescription(query: string, threshold: number, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<ZeroLevelGraphChunkRef>[]>
    listByVertexTag(tags: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<ZeroLevelGraphChunkRef[]>
    getItselfAndItsNeighbors(chunkId: string): Promise<OneLevelGraphChunkRef[]>
    appendNewConnections(chunkId: string, connections: DirectionalGraphVertex<string>[]): Promise<ZeroLevelGraphChunkRef>
    removeConnections(chunkId: string, connectionId: string[]): Promise<ZeroLevelGraphChunkRef>
}



// sample usage, assuming data is already stored in /docs and SQL database

export class RawChunkFileAccesor implements RawChunkAccessor {

    constructor(
        rootDirectory: string,
        filePathToRawIdFn: (relativeFilePath: string) => string,
        rawIdToFilePathFn: (rawId: string) => string) {
    }
    list(rawIds: string[]): Promise<RawChunk[]> {
        throw new Error("Method not implemented.");
    }

    get(rawId: string): Promise<RawChunk> {
        throw new Error("Method not implemented.");
    }
    set(rawChunk: RawChunk): Promise<boolean> {
        throw new Error("Method not implemented.");
    }

    getIterator(): RewindableIterator<RawChunk> {
        throw new Error("Method not implemented.");
    }

}

export class PostgresBaseChunkRefRepo implements BaseChunkRefRepo {
    constructor(dbInstance: PostgresDbInstance) {

    }
    getById(id: string): Promise<BaseChunkRef> {
        throw new Error("Method not implemented.");
    }
    getByRawId(rawId: string): Promise<BaseChunkRef> {
        throw new Error("Method not implemented.");
    }
    set(chunkRef: BaseChunkRef): Promise<boolean> {
        throw new Error("Method not implemented.");
    }

}
export class PostgresVectorizedChunkRepo implements VectorizedChunkRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {

    }
    list(query: string, threshold: UnsignedNormalizedNumber, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<BaseChunkRef>[]> {
        throw new Error("Method not implemented.");
    }
    setWithChunk(chunkId: string, content: string): Promise<VectorizedChunkRef> {
        throw new Error("Method not implemented.");
    }
}
export class PostgresGraphedChunkRepo implements GraphedChunkRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {

    }
    appendNewConnections(chunkId: string, connections: DirectionalGraphVertex<string>[]): Promise<ZeroLevelGraphChunkRef> {
        throw new Error("Method not implemented.");
    }
    removeConnections(chunkId: string, connectionId: string[]): Promise<ZeroLevelGraphChunkRef> {
        throw new Error("Method not implemented.");
    }
    listByVertexDescription(query: string, threshold: number, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<ZeroLevelGraphChunkRef>[]> {
        throw new Error("Method not implemented.");
    }
    listByVertexTag(tags: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<ZeroLevelGraphChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    getItselfAndItsNeighbors(chunkId: string): Promise<OneLevelGraphChunkRef[]> {
        throw new Error("Method not implemented.");
    }

}

export class PostgresBM25KeywordChunkRepo implements BM25ChunkRefRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {

    }

    listByKeywords(keywords: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    appendKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    resetKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    removeKeywords(chunkId: string, keywords: string[]): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }

}

export class PostgresMetadataChunkRefRepo implements MetadataChunkRefRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {

    }
    listByKeyValues(KeyValueTuples: KeyValueTuple[], type: AND_OR, whitelistChunkIds?: string[]): Promise<MetadataChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    appendKeyValues(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    resetKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    removeKeywords(KeyValueTuples: KeyValueTuple[]): Promise<MetadataChunkRef[]> {
        throw new Error("Method not implemented.");
    }

}

type Ranked<T> = {
    correlation: SignedNormalizedNumber
    item: T
}
interface Reranker<T> {
    rerank(query: string, items: T[]): Promise<Ranked<T>[]>
}

class CrossEncoderReranker<T> implements Reranker<T> {
    constructor(itemToContextFn: (item: T) => string) {

    }
    rerank(query: string, items: T[]): Promise<Ranked<T>[]> {
        throw new Error("Method not implemented.");
    }

}


type PostgresDbInstance = {}
const dbInstance: PostgresDbInstance = {}

const rawChunkAccessor = new RawChunkFileAccesor("/docs", fp => fp, rawId => rawId)

const baseChunkRefRepo = new PostgresBaseChunkRefRepo(dbInstance)

const vectorizedChunkRefRepo = new PostgresVectorizedChunkRepo(baseChunkRefRepo)

const graphedChunkRefRepo = new PostgresGraphedChunkRepo(baseChunkRefRepo)

const bm25KeywordChunkRefRepo = new PostgresBM25KeywordChunkRepo(baseChunkRefRepo)

const metadataChunkRefRepo = new PostgresMetadataChunkRefRepo(baseChunkRefRepo)

function toTuples(dict: Record<string, string[]>): KeyValueTuple[] {
    const tuples: KeyValueTuple[] = []
    Object.keys(dict).forEach(key => {
        const values = dict[key]
        values.forEach(value => {
            tuples.push({ key, value })
        })
    })
    return tuples
}
type ListWithIdentifierFn<T> = {
    list: T[]
    identifierFn: (item: T) => string
}
function toDict<T>(l: ListWithIdentifierFn<T>): Record<string, T> {
    const dict: Record<string, T> = {}
    l.list.forEach(x => {
        const key = l.identifierFn(x)
        dict[key] = x
    })
    return dict
}
type MergingFn<T1, T2, TOut> = (item1: T1, item2: T2) => TOut
function Join<T1, T2, TOut>(l1: ListWithIdentifierFn<T1>, l2: ListWithIdentifierFn<T2>, mergingFn: MergingFn<T1, T2, TOut>) {
    const tOuts: TOut[] = []
    const l1Dict = toDict(l1)
    l2.list.forEach(i2 => {
        const key2 = l2.identifierFn(i2)
        const i1 = l1Dict[key2]
        if (i1) {
            const tOut = mergingFn(i1, i2)
            tOuts.push(tOut)
        }
    })
    return tOuts
}


const query = "What happens with the economy during medieval times in Europe"
const keywords = ["medieval", "economy"]
const metadatas = {
    "region": ["europe"],
    "aspect": ["economy"]
}


// retrieve by vector, filter by keywords, then do reranker
async function queryByVectorWithReranker(query: string, metadatas: Record<string, string[]>): Promise<BaseChunk[]> {

    const initialChunkRefsVectorResult = await vectorizedChunkRefRepo.list(query, 0.5, 20)
    const initialChunkRefs = initialChunkRefsVectorResult.map(x => x.item)
    const initialChunkIds = initialChunkRefs.map(x => x.chunkId)
    const filteredByMetadata = await metadataChunkRefRepo.listByKeyValues(toTuples(metadatas), "AND", initialChunkIds)
    const joinedChunk = Join({
        list: initialChunkRefs,
        identifierFn: x => x.chunkId
    }, {
        list: filteredByMetadata,
        identifierFn: x => x.chunkId
    }, (a, b) => a)
    const rawIds = joinedChunk.map(x => x.rawId)
    const rawChunks = await rawChunkAccessor.list(rawIds)

    const baseChunks = Join({
        list: joinedChunk,
        identifierFn: x => x.rawId
    }, {
        list: rawChunks,
        identifierFn: x => x.rawId
    }, (a, b) => ({ ...a, ...b } as BaseChunk))

    const crossEncoderReranker = new CrossEncoderReranker<BaseChunk>(x => x.content)

    const rerankedBaseChunks = await crossEncoderReranker.rerank(query, baseChunks)
    const top5FinalData = rerankedBaseChunks
        .filter(x => x.correlation > 0.8)
        .map(x => x.item)
        .slice(0, 5)
    return top5FinalData
}
