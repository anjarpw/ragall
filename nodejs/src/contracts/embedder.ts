import type { Vector } from "../models/anchor.js"

/** Turns text into a vector. Its size must match the vector columns of the database. */
export interface Embedder {
    embed(text: string): Promise<Vector>
}
