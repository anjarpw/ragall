import { pipeline, type DataType } from "@huggingface/transformers"
import type { Embedder } from "../../contracts/embedder.js"
import type { Vector } from "../../models/anchor.js"

export type EmbedderOptions = {
    modelId: string            // a Hugging Face embedding model with ONNX weights
    dtype: DataType            // "q8" is smaller and faster, "fp32" slightly more precise
    pooling: "mean" | "cls"    // how the model was trained to combine its token vectors
}

export const DEFAULT_EMBEDDER_OPTIONS: EmbedderOptions = {
    modelId: "Xenova/all-MiniLM-L6-v2",
    dtype: "q8",
    pooling: "mean",
}

/** The size of the default model's vectors: createSchema needs it. Another model may differ. */
export const DEFAULT_EMBEDDER_DIMENSIONS = 384

export type EmbedText = (text: string) => Promise<Vector>

/** Loads a model and returns how to embed with it. */
export type LoadEmbeddingModel = (options: EmbedderOptions) => Promise<EmbedText>

/** Downloads the model on first use (cached afterwards) and runs it locally with transformers.js. */
export const loadTransformersEmbeddingModel: LoadEmbeddingModel = async ({ modelId, dtype, pooling }) => {
    const extract = await pipeline("feature-extraction", modelId, { dtype })
    return async text => {
        // normalized to length 1; text longer than the model accepts is cut
        const output = await extract(text, { pooling, normalize: true })
        return Array.from(output.data as ArrayLike<number>, Number)
    }
}

/**
 * A local embedding model. The model is loaded once, on first use, and shared by all calls.
 * Use the same model for indexing and for searching: vectors of different models cannot be compared.
 */
export class TransformersEmbedder implements Embedder {
    private readonly options: EmbedderOptions
    private model: Promise<EmbedText> | undefined

    constructor(options: Partial<EmbedderOptions> = {}, private readonly load: LoadEmbeddingModel = loadTransformersEmbeddingModel) {
        this.options = { ...DEFAULT_EMBEDDER_OPTIONS, ...options }
    }

    async embed(text: string): Promise<Vector> {
        const embedText = await this.loaded()
        return embedText(text)
    }

    /** A failed load is not kept, so the next call tries again. */
    private loaded(): Promise<EmbedText> {
        this.model ??= this.load(this.options).catch(error => {
            this.model = undefined
            throw error
        })
        return this.model
    }
}
