/** Identifies a source in storage. */
export type SourceKey = {
    sourceTypeKey: string // external type key, e.g. "DIR/medical_record"
    sourceKey: string     // external source, e.g. "cardiology/a.md"
}
