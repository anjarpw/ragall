import { z } from "zod"
import type { GraphAnchorRepo } from "../contracts/repository.js"
import type { AND_OR, VectorSearch } from "../models/anchor.js"
import type { StepGenerator } from "../pipe.js"

export type GraphDescriptionParams = VectorSearch & {
    basedOnPrevious: boolean
}

export type GraphTagParams = {
    tags: string[]
    type: AND_OR
    basedOnPrevious: boolean
}

export class GraphRetrieval {
    constructor(private readonly gr: GraphAnchorRepo) { }

    // any: each generator has its own params type
    getStepGenerators(): StepGenerator<any>[] {
        return [this.byDescription(), this.byTag(), this.neighbors()]
    }

    private byDescription(): StepGenerator<GraphDescriptionParams> {
        const generator: StepGenerator<GraphDescriptionParams> = {
            identifier: "graph:description",
            description: "Finds anchors whose connections are described by something similar in meaning to the query. "
                + "Params: query (text), threshold (minimum similarity, -1 to 1, default 0), topK (default 10), "
                + "basedOnPrevious (true searches only within the previous step's anchors, false searches everything).",
            paramNames: ["query", "threshold", "topK", "basedOnPrevious"],
            availableProps: z.strictObject({
                query: z.string().min(1),
                threshold: z.number().min(-1).max(1).default(0),
                topK: z.number().int().positive().default(10),
                basedOnPrevious: z.boolean(),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    const { query, threshold, topK, basedOnPrevious } = params
                    if (basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }
                    const whitelist = basedOnPrevious ? previousAnchorIds : undefined
                    return this.gr.listByVertexDescription(query, threshold, topK, whitelist)
                },
            }),
        }
        return generator
    }

    private byTag(): StepGenerator<GraphTagParams> {
        const generator: StepGenerator<GraphTagParams> = {
            identifier: "graph:tag",
            description: "Finds anchors by the tags of their connections. "
                + "Params: tags (list), type (\"AND\" needs all of them, \"OR\" any, default \"OR\"), "
                + "basedOnPrevious (true searches only within the previous step's anchors, false searches everything).",
            paramNames: ["tags", "type", "basedOnPrevious"],
            availableProps: z.strictObject({
                tags: z.array(z.string().min(1)).min(1),
                type: z.enum(["AND", "OR"]).default("OR"),
                basedOnPrevious: z.boolean(),
            }),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    if (params.basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }
                    const whitelist = params.basedOnPrevious ? previousAnchorIds : undefined
                    return this.gr.listByVertexTag(params.tags, params.type, whitelist)
                },
            }),
        }
        return generator
    }

    private neighbors(): StepGenerator<Record<string, never>> {
        const generator: StepGenerator<Record<string, never>> = {
            identifier: "graph:neighbors",
            description: "Expands each of the previous step's anchors to itself and its connected anchors. "
                + "Needs an earlier step or initial anchor ids. Takes no params.",
            paramNames: [],
            availableProps: z.strictObject({}),
            generatePipeStep: params => ({
                params,
                generatorRef: generator,
                run: async previousAnchorIds => {
                    // in the previous ranking: the neighbors of a better anchor come first
                    const perAnchor = await Promise.all(
                        previousAnchorIds.map(id => this.gr.getItselfAndItsNeighbors(id)))
                    return perAnchor.flat()
                },
            }),
        }
        return generator
    }
}
