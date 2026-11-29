import type {
    RawChunkAccessor,
} from "../../contracts/repository.js";
import type {
    RewindableIterator,
    RawChunk,
} from "../../models.js";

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
