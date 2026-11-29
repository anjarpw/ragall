// An Anchor is one chunk's identity plus the "aspects" collected about it.

/** Where something was derived from, to detect stale index entries. */
export type Source = {
    rawId: string      // e.g. "/path/to/file"
    rawTypeId: string  // which accessor reads it, e.g. "MARKDOWN_DIR:/doc"
    hashValue: string  // hash of exactly what was used, including added context
}

export type VectorQueryResult = {
    query: string
    cosineSimilarity: number // -1 to 1
}

export type BM25QueryResult = {
    query: string
    score: number // 0 or higher, not normalized
}

export type Aspects = {
    rawContext: Source & { content: string }
    additionalContext: { basedOn: Source, text: string }
    vector: {
        basedOn: Source & { additionalContext?: string }
        value: number[]
        results?: VectorQueryResult[] // one per query that retrieved it
    }
    bm25: {
        basedOn: Source & { additionalContext?: string }
        terms: Record<string, number> // word -> count
        wordsCount: number
        results?: BM25QueryResult[]
    }
    // TODO: graph, rerank
}

export type AspectName = keyof Aspects

/** Each aspect is either absent or complete. */
export type Anchor = { id: string } & Partial<Aspects>

/** An Anchor that definitely has these aspects, e.g. With<"vector" | "rawContext">. */
export type With<K extends AspectName> = Anchor & Required<Pick<Aspects, K>>

/** An Anchor that was retrieved by these searches, so it has their results. */
export type Retrieved<K extends "vector" | "bm25"> = With<K> & {
    [P in K]: { results: NonNullable<Aspects[P]["results"]> }
}
