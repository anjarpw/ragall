import type {
    BaseChunkRefRepo,
} from "../../contracts/repository.js";
import type {
    BaseChunkRef,
} from "../../models.js";
import type { PostgresDbInstance } from "./db.js";

export class PostgresBaseChunkRefRepo implements BaseChunkRefRepo {
    constructor(dbInstance: PostgresDbInstance) {

    }
    listByIds(chunkIds: string[]): Promise<BaseChunkRef[]> {
        throw new Error("Method not implemented.");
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
