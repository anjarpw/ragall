import type { Embedder } from "../../contracts/embedder.js"
import type { BM25AnchorRepo, MetadataAnchorRepo, VectorAnchorRepo } from "../../contracts/repository.js"
import type { AnchorBase, BM25Map, Metadata } from "../../models/anchor.js"

export interface IndexStoreManager {
    readonly name: string
    /**
     * Extracts what this index needs from source and stores it under anchorId.
     * anchor is the stored base anchor, for the repositories' other fields.
     */
    index(anchorId: string, source: string, anchor: AnchorBase): Promise<void>
    remove(anchorId: string): Promise<void>
}

/** Lowercased words and numbers. Codes such as "e-1234" or "v1.2" stay whole. No stemming. */
export function tokenize(text: string): string[] {
    return text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:[._'’-][\p{L}\p{M}\p{N}]+)*/gu) ?? []
}

export type BM25Config = {
    tokenize?: (text: string) => string[] // queries must be tokenized the same way
    stopWords?: Iterable<string>          // as the tokenizer writes them
}

export class BM25StoreManager implements IndexStoreManager {
    readonly name = "bm25"
    private readonly tokenize: (text: string) => string[]
    private readonly stopWords: Set<string>

    constructor(private readonly bm25AnchorRepo: BM25AnchorRepo, config: BM25Config = {}) {
        this.tokenize = config.tokenize ?? tokenize
        this.stopWords = new Set(config.stopWords)
    }

    /** Counts each keyword. */
    extract(source: string): BM25Map {
        const counts = new Map<string, number>()
        for (const term of this.tokenize(source)) {
            if (!this.stopWords.has(term)) {
                counts.set(term, (counts.get(term) ?? 0) + 1)
            }
        }
        return Object.fromEntries(counts)
    }

    async index(anchorId: string, source: string, anchor: AnchorBase): Promise<void> {
        await this.bm25AnchorRepo.upsert({ ...anchor, anchorId, structure: { keywords: this.extract(source) } })
    }

    async remove(anchorId: string): Promise<void> {
        await this.bm25AnchorRepo.remove(anchorId)
    }
}

export class MetadataStoreManager implements IndexStoreManager {
    readonly name = "metadata"

    constructor(
        private readonly metadataAnchorRepo: MetadataAnchorRepo,
        readonly extract: (source: string, anchor: AnchorBase) => Metadata | Promise<Metadata>,
    ) { }

    async index(anchorId: string, source: string, anchor: AnchorBase): Promise<void> {
        const metadata = await this.extract(source, anchor)
        await this.metadataAnchorRepo.upsert({ ...anchor, anchorId, structure: { metadata } })
    }

    async remove(anchorId: string): Promise<void> {
        await this.metadataAnchorRepo.remove(anchorId)
    }
}

export class VectorStoreManager implements IndexStoreManager {
    readonly name = "vector"

    constructor(
        private readonly vectorAnchorRepo: VectorAnchorRepo,
        private readonly embedder: Embedder, // the same model as for queries
    ) { }

    async index(anchorId: string, source: string, anchor: AnchorBase): Promise<void> {
        const vector = await this.embedder.embed(source)
        await this.vectorAnchorRepo.upsert({ ...anchor, anchorId, structure: { vector } })
    }

    async remove(anchorId: string): Promise<void> {
        await this.vectorAnchorRepo.remove(anchorId)
    }
}
