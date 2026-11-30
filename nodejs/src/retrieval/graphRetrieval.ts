import { z } from "zod"
import type { GraphAnchorRepo } from "../contracts/repository.js"
import { StepGenerator } from "../libraries/generator/generator.js"
import type { AND_OR, VectorSearch } from "../models/anchor.js"
import { andOr, basedOnPrevious, searchMethod, topK } from "./params.js"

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
        return new StepGenerator({
            identifier: "graph:description",
            description: `
                Finds anchors whose outgoing connections are described by something similar in meaning to the query.
            `,
            samples: [
                { description: "Search the relations by meaning.", params: { query: "is the cause of", topK: 10, basedOnPrevious: false } },
                { description: "Search within the previous results, with a minimum similarity.", params: { query: "is treated with", threshold: 0.5, topK: 5, basedOnPrevious: true } },
            ],
            availableProps: z.strictObject({
                query: z.string().min(1).describe("The text to search for."),
                threshold: z.number().min(-1).max(1).default(0).describe("The minimum similarity."),
                topK: topK(10),
                method: searchMethod("COMPUTE"),
                basedOnPrevious,
            }),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    const { query, threshold, topK, method, basedOnPrevious } = params
                    if (basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }
                    const whitelist = basedOnPrevious ? previousAnchorIds : undefined
                    return this.gr.listByVertexDescription(query, threshold, topK, method, whitelist)
                },
            }),
        })
    }

    private byTag(): StepGenerator<GraphTagParams> {
        return new StepGenerator({
            identifier: "graph:tag",
            description: `
                Finds anchors by the tags of their outgoing connections.
            `,
            samples: [
                { description: "Find the relations with a tag.", params: { tags: ["causes"], type: "OR", basedOnPrevious: false } },
                { description: "Keep the previous results that have either tag.", params: { tags: ["causes", "treats"], type: "OR", basedOnPrevious: true } },
            ],
            availableProps: z.strictObject({
                tags: z.array(z.string().min(1)).min(1).describe("The tags to look for."),
                type: andOr("OR"),
                basedOnPrevious,
            }),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    if (params.basedOnPrevious && previousAnchorIds.length === 0) {
                        return []
                    }
                    const whitelist = params.basedOnPrevious ? previousAnchorIds : undefined
                    return this.gr.listByVertexTag(params.tags, params.type, whitelist)
                },
            }),
        })
    }

    private neighbors(): StepGenerator<Record<string, never>> {
        return new StepGenerator({
            identifier: "graph:neighbors",
            description: `
                Expands each of the previous step's anchors to itself and the anchors it points to.
                Connections are one-way: if A points to B, B does not point to A unless it has its own connection.
                Needs an earlier step or initial anchor ids.
            `,
            samples: [
                { description: "No params are needed.", params: {} },
                { description: "Expand what an earlier step found; there is nothing to set.", params: {} },
            ],
            needsPrevious: true,
            availableProps: z.strictObject({}),
            generatePipeStep: params => ({
                params,
                run: async previousAnchorIds => {
                    // in the previous ranking: the neighbors of a better anchor come first
                    const perAnchor = await Promise.all(
                        previousAnchorIds.map(id => this.gr.getItselfAndItsNeighbors(id)))
                    return perAnchor.flat()
                },
            }),
        })
    }
}
