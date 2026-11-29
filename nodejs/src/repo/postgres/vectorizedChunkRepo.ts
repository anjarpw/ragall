import type {
    VectorizedChunkRepo,
} from "../../contracts/repository.js";
import type {
    UnsignedNormalizedNumber,
    VectorizedChunkRef,
    VectorResult,
} from "../../models.js";
import type { PostgresBaseChunkRefRepo } from "./baseChunkRefRepo.js";

export class PostgresVectorizedChunkRepo implements VectorizedChunkRepo {
    constructor(baseChunkRepo: PostgresBaseChunkRefRepo) {

    }
    list(query: string, threshold: UnsignedNormalizedNumber, limit: number, whitelistChunkIds?: string[]): Promise<VectorResult<VectorizedChunkRef>[]> {
        throw new Error("Method not implemented.");
    }
    setWithChunk(chunkId: string, content: string): Promise<VectorizedChunkRef> {
        throw new Error("Method not implemented.");
    }
}
