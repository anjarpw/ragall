import type {
    Reranker,
} from "./contracts/repository.js";
import type {
    BaseChunk,
    KeyValueTuple,
    Ranked,
} from "./models.js";
import type { PostgresDbInstance } from "./repo/postgres/db.js";
import { RawChunkFileAccesor } from "./repo/localfs/rawChunkFileAccessor.js";
import { PostgresBaseChunkRefRepo } from "./repo/postgres/baseChunkRefRepo.js";
import { PostgresVectorizedChunkRepo } from "./repo/postgres/vectorizedChunkRepo.js";
import { PostgresGraphedChunkRepo } from "./repo/postgres/graphedChunkRepo.js";
import { PostgresBM25KeywordChunkRepo } from "./repo/postgres/bm25ChunkRefRepo.js";
import { PostgresMetadataChunkRefRepo } from "./repo/postgres/metadataChunkRefRepo.js";

class CrossEncoderReranker<T> implements Reranker<T> {
    constructor(itemToContextFn: (item: T) => string) {

    }
    rerank(query: string, items: T[]): Promise<Ranked<T>[]> {
        throw new Error("Method not implemented.");
    }

}


// sample usage, assuming data is already stored in /docs and SQL database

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
