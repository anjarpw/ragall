import { z } from "zod"
import type { AnyRetrievedAnchor, TRetrieval } from "../src/models/anchor.js"
import { StepGenerator } from "../src/libraries/generator/generator.js"
import { StepCatalog, type SerializedStep, type Step } from "../src/libraries/pipe/pipe.js"

/** A fresh StepCatalog, so that tests do not share registrations. */
export function resetCatalog(): StepCatalog {
    (StepCatalog as unknown as { singleton: StepCatalog | undefined }).singleton = undefined
    return StepCatalog.instance()
}

export function anchor(anchorId: string, retrieval: TRetrieval = { method: "fake" }, structure: object = {}): AnyRetrievedAnchor {
    return {
        anchorId,
        sourceTypeKey: "test",
        sourceKey: `source-${anchorId}`,
        sourceHash: `hash-${anchorId}`,
        enrichedSource: "",
        structure,
        retrieval,
    }
}

export function ids(anchors: { anchorId: string }[]): string[] {
    return anchors.map(x => x.anchorId)
}

/** "1", "2", ... "n" */
export function range(n: number): string[] {
    return Array.from({ length: n }, (_, i) => String(i + 1))
}

export function serializedStep(identifier: string, params: Record<string, unknown> = {}): SerializedStep {
    return { identifier, description: "", params }
}

/** Builds a step the way StepCatalog.parseSteps does: params validated, defaults filled in. */
export function build<T extends Record<string, unknown>>(generator: StepGenerator<T>, params: unknown): Step<T> {
    return generator.generatePipeStep(generator.availableProps.parse(params))
}

export type FakeStep = {
    generator: StepGenerator<Record<string, unknown>>
    calls: string[][] // the previousAnchorIds of each run
}

/** A step that returns fixed ids, or ids computed from its input. Its retrieval method is its identifier. */
export function fakeStep(identifier: string, output: string[] | ((previous: string[]) => string[])): FakeStep {
    const calls: string[][] = []
    const generator = new StepGenerator<Record<string, unknown>>({
        identifier,
        description: `fake ${identifier}`,
        availableProps: z.record(z.string(), z.unknown()),
        generatePipeStep: params => ({
            params,
            run: async previous => {
                calls.push(previous)
                const result = typeof output === "function" ? output(previous) : output
                return result.map(id => anchor(id, { method: identifier }))
            },
        }),
    })
    return { generator, calls }
}

/** A repository function that records its arguments and returns anchors for the given ids. */
export function recorder(found: string[], structure: object = {}) {
    const calls: unknown[][] = []
    const fn = async (...args: unknown[]): Promise<AnyRetrievedAnchor[]> => {
        calls.push(args)
        return found.map(id => anchor(id, { method: "fake" }, structure))
    }
    return { fn, calls }
}
