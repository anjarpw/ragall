import type {
    MetadataChunkRefRepo,
} from "../../contracts/repository.js";
import type {
    AND_OR,
    MetadataChunkRef,
    KeyValueTuple,
} from "../../models.js";
import type { PostgresBaseChunkRefRepo } from "./baseChunkRefRepo.js";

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
