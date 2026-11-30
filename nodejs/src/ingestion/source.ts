/** Identifies a source in storage. Matches sourceTypeKey and sourceKey of AnchorBase. */
export type SourceKey = {
    sourceTypeKey: string // e.g. "DIR/medical_record"
    sourceKey: string     // e.g. "cardiology/a.md"
}

/** One loaded item to be indexed. */
export interface SourceOf<T> {
    getKey(): SourceKey
    getSource(): string // the content
    getRef(): T         // where it came from: a path, a URL, ...
}
