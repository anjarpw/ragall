import type {
    BM25ChunkRefRepo,
} from "../../contracts/repository.js";
import type {
    AND_OR,
    BM25ChunkRef,
    BM25Stats,
} from "../../models.js";
import type { PostgresBaseChunkRefRepo } from "./baseChunkRefRepo.js";

export class PostgresBM25KeywordChunkRepo implements BM25ChunkRefRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {
    }

    listByKeywords(keywords: string[], type: AND_OR, whitelistChunkIds?: string[]): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    upsert(chunkId: string, wordsCount: number, keywords: Map<string, number>): Promise<BM25ChunkRef[]> {
        throw new Error("Method not implemented.");
    }
    remove(chunkId: string): Promise<boolean> {
        throw new Error("Method not implemented.");
    }
    getStats(terms: string[]): Promise<BM25Stats> {
        throw new Error("Method not implemented.");
    }
}
