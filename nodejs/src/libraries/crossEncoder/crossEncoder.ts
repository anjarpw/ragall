import { AutoModelForSequenceClassification, AutoTokenizer, type DataType } from "@huggingface/transformers"

/** Scores how relevant each passage is to the query. Higher is more relevant. */
export interface CrossEncoder {
    /** One raw score (a logit) per passage, in the same order. */
    score(query: string, passages: string[]): Promise<number[]>
}

export type CrossEncoderOptions = {
    modelId: string      // a Hugging Face cross-encoder with ONNX weights
    dtype: DataType      // "q8" is smaller and faster, "fp32" slightly more precise
    batchSize: number    // pairs scored in one model call; lower uses less memory
    maxLength: number    // tokens per query + passage pair; longer passages are cut
}

export const DEFAULT_CROSS_ENCODER_OPTIONS: CrossEncoderOptions = {
    modelId: "Xenova/ms-marco-MiniLM-L-6-v2",
    dtype: "q8",
    batchSize: 16,
    maxLength: 512,
}

/** Scores one batch: one score per passage. */
export type ScoreBatch = (query: string, passages: string[]) => Promise<number[]>

/** Loads a model and returns how to score with it. */
export type LoadModel = (options: CrossEncoderOptions) => Promise<ScoreBatch>

/** Downloads the model on first use (cached afterwards) and runs it locally with transformers.js. */
export const loadTransformersModel: LoadModel = async ({ modelId, dtype, maxLength }) => {
    const [tokenizer, model] = await Promise.all([
        AutoTokenizer.from_pretrained(modelId),
        AutoModelForSequenceClassification.from_pretrained(modelId, { dtype }),
    ])

    return async (query, passages) => {
        const inputs = tokenizer(passages.map(() => query), {
            text_pair: passages,
            padding: true,
            truncation: true,
            max_length: maxLength,
        })
        const { logits } = await model(inputs)
        // shape [passages, labels]: with several labels, the last one is "relevant"
        const labels = logits.dims[1] ?? 1
        const data = logits.data as ArrayLike<number>
        return passages.map((_, i) => Number(data[i * labels + labels - 1]))
    }
}

/** A local cross-encoder. The model is loaded once, on first use, and shared by all calls. */
export class TransformersCrossEncoder implements CrossEncoder {
    private readonly options: CrossEncoderOptions
    private model: Promise<ScoreBatch> | undefined

    constructor(options: Partial<CrossEncoderOptions> = {}, private readonly load: LoadModel = loadTransformersModel) {
        this.options = { ...DEFAULT_CROSS_ENCODER_OPTIONS, ...options }
        if (!Number.isInteger(this.options.batchSize) || this.options.batchSize < 1) {
            throw new Error(`batchSize must be a positive integer, got ${this.options.batchSize}`)
        }
    }

    async score(query: string, passages: string[]): Promise<number[]> {
        if (passages.length === 0) {
            return []
        }

        const scoreBatch = await this.loaded()
        const scores: number[] = []
        for (let start = 0; start < passages.length; start += this.options.batchSize) {
            const batch = passages.slice(start, start + this.options.batchSize)
            const batchScores = await scoreBatch(query, batch)
            if (batchScores.length !== batch.length) {
                throw new Error(`the model returned ${batchScores.length} scores for ${batch.length} passages`)
            }
            scores.push(...batchScores)
        }
        return scores
    }

    /** A failed load is not kept, so the next call tries again. */
    private loaded(): Promise<ScoreBatch> {
        this.model ??= this.load(this.options).catch(error => {
            this.model = undefined
            throw error
        })
        return this.model
    }
}
