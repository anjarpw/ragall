// An Anchor is one chunk's identity. Everything known about it is a "result".


export type Vector = number[]

export type SignedNormalizedNumber = number // from -1 to 1

export type UnsignedNormalizedNumber = number // from 0 to 1


/** Where something was derived from, to detect stale index entries. */
export type Source = {
    rawId: string      // e.g. "/path/to/file"
    rawTypeId: string  // which accessor reads it, e.g. "MARKDOWN_DIR:/doc"
    hashValue: string  // hash of exactly what was used, including added context
}

export type IndexedSource = Source & { additionalContext?: string }

export type SimpleDirectionalGraphVertex = {
    toAnchorId: string
    vertexId: string
    weight: SignedNormalizedNumber // normalized weight ranged from -1 to 1
    description: string // example: "this will dig further into the detail on the aftermath of civil war"
    tag: string[]
    vector: Vector // vectorize the description (+ tag)
}

/** What a pipeline run can learn about an anchor. Retrievals always carry their result. */
export type RetrievedResult = {
    rawContext: Source & { content: string }
    additionalContext: { basedOn: Source, text: string }
    vector: {
        basedOn: IndexedSource
        query: string
        cosineSimilarity: number // -1 to 1
    }
    bm25: {
        basedOn: IndexedSource
        query: string
        score: number // 0 or higher, not normalized
    }
    merge: { score: number }
    rerank: { query: string, score: number }
    graph: {
        connections: SimpleDirectionalGraphVertex[]
    }
}

export type ResultType = keyof RetrievedResult

/** Checking `type` narrows `value`. */
export type Result<T extends ResultType = ResultType> =
    { [K in T]: { type: K, value: RetrievedResult[K] } }[T]

export type AnchorWithResult<T extends ResultType = ResultType> =
    { anchorId: string } & Result<T>

/** One thing learned during a run, and which step learned it. */
export type HistoryEntry = Result & { step: string }

/** Lives for one pipeline run only. Key: anchorId. */
export type History = Map<string, HistoryEntry[]>

// Writing to repositories: no results here. Deleting needs only the anchorId.

export type VectorCreation = {
    anchorId: string
    basedOn: IndexedSource
    embedding: number[]
}
export type VectorUpdate = VectorCreation

export type BM25Creation = {
    anchorId: string
    basedOn: IndexedSource
    terms: Record<string, number> // word -> count
    wordsCount: number
}
export type BM25Update = BM25Creation
