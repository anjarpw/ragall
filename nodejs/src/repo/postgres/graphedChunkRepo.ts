import type {
    GraphedChunkRepo,
} from "../../contracts/repository.js";
import type {
    AND_OR,
    VectorResult,
    DirectionalGraphVertex,
    ZeroLevelGraphChunkRef,
    OneLevelGraphChunkRef,
} from "../../models.js";
import type { PostgresBaseChunkRefRepo } from "./baseChunkRefRepo.js";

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
