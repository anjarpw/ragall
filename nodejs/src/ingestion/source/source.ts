import type { SourceKey } from "../../models/index.js"

/** One loaded item to be indexed. */
export interface SourceOf<T> {
    getKey(): SourceKey
    getSource(): string // the content
    getRef(): T         // where it came from: a path, a URL, ...
}
