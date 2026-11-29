import { z } from "zod"
import type { Merger } from "./contracts/merger.js"
import type { AnyRetrievedAnchor } from "./models/anchor.js"



/** Describes a kind of step and builds it. JSON.stringify gives what an LLM needs to see. */
export interface StepGenerator<T extends Record<string, unknown> = any> {
    identifier: string                   // e.g. "rerank"
    description: string                  // what the step is good and bad at
    paramNames: (keyof T & string)[]
    availableProps: z.ZodType<T>
    generatePipeStep(params: T): Step<T>
}

/** Describes a way of merging ranked lists and builds the tool that does it. */
export interface MergerGenerator<T extends Record<string, unknown> = any> {
    identifier: string                   // e.g. "rrf"
    description: string
    paramNames: (keyof T & string)[]
    availableProps: z.ZodType<T>
    generateMerger(params: T): Merger
}

/** One step of a Pipe. */
export interface Step<T extends Record<string, unknown> = any> {
    params: T
    /** Takes the previous step's anchor ids and returns its results, sorted, best first. */
    run: RunPipeStep
    generatorRef: StepGenerator<T>
}
export type SerializedStep<T extends Record<string, unknown> = Record<string, unknown>> = {
    identifier: string                   // e.g. "rerank"
    description: string                  // what the step is good and bad at
    params: T
}
export type SerializedMerger<T extends Record<string, unknown> = Record<string, unknown>> = {
    identifier: string                   // e.g. "rerank"
    description: string                  // what the step is good and bad at
    params: T
}


export type RunPipeStep = (previousAnchorIds: string[]) => Promise<AnyRetrievedAnchor[]>


/** The singleton registry of generators. Fill it during startup. */
export class StepCatalog {
    private static singleton: StepCatalog | undefined

    // key: identifier. No prototype, so a name such as "constructor" is not found by accident
    private readonly generators: Record<string, StepGenerator<any>> = Object.create(null)

    private readonly mergers: Record<string, MergerGenerator<any>> = Object.create(null)

    private constructor() { }

    static instance(): StepCatalog {
        return StepCatalog.singleton ??= new StepCatalog()
    }

    /** Steps and mergers have separate identifiers. */
    register<T extends Record<string, unknown>>(type: "StepGenerator", generator: StepGenerator<T>): void
    register<T extends Record<string, unknown>>(type: "MergerGenerator", generator: MergerGenerator<T>): void
    register(type: "StepGenerator" | "MergerGenerator", generator: StepGenerator<any> | MergerGenerator<any>): void {
        const registry: Record<string, unknown> = type === "StepGenerator" ? this.generators : this.mergers
        if (generator.identifier in registry) {
            const kind = type === "StepGenerator" ? "step" : "merger"
            throw new Error(`${kind} "${generator.identifier}" is already registered`)
        }
        registry[generator.identifier] = generator
    }

    get(identifier: string): StepGenerator<any> | undefined {
        return this.generators[identifier]
    }

    /** In registration order. */
    list(): StepGenerator<any>[] {
        return Object.values(this.generators)
    }

    /**
     * The reverse of Pipe.describe(): builds the steps from its output.
     * Only identifier and params are used. Error messages are meant to be read by an LLM.
     */
    parseSteps(serialized: SerializedStep[]): Step[] {
        return serialized.map(({ identifier, params }) => {
            const generator = this.get(identifier)
            if (!generator) {
                throw new Error(`unknown step "${identifier}". Available: ${Object.keys(this.generators).join(", ")}`)
            }

            return generator.generatePipeStep(parseParams(identifier, generator.availableProps, params))
        })
    }

    getMerger(identifier: string): MergerGenerator<any> | undefined {
        return this.mergers[identifier]
    }

    /** In registration order. */
    listMergers(): MergerGenerator<any>[] {
        return Object.values(this.mergers)
    }

    /** Builds the tool, and returns it with its serialized form, defaults filled in. */
    parseMerger({ identifier, params }: SerializedMerger): { tool: Merger, serialized: SerializedMerger } {
        const generator = this.getMerger(identifier)
        if (!generator) {
            throw new Error(`unknown merger "${identifier}". Available: ${Object.keys(this.mergers).join(", ")}`)
        }
        const parsed = parseParams(identifier, generator.availableProps, params)
        return {
            tool: generator.generateMerger(parsed),
            serialized: { identifier, description: generator.description, params: parsed },
        }
    }
}


function parseParams<T>(identifier: string, schema: z.ZodType<T>, params: unknown): T {
    const parsed = schema.safeParse(params)
    if (!parsed.success) {
        const problems = parsed.error.issues
            .map(issue => `${issue.path.join(".") || "params"}: ${issue.message}`)
            .join("; ")
        throw new Error(`invalid params for "${identifier}": ${problems}`)
    }
    return parsed.data
}


export type PipeResult = {
    anchorIds: string[] // output of the last step, in its order
    chronologicalRetrievalMap: Record<string, AnyRetrievedAnchor[]> // key: anchorId, oldest first
}


export class Pipe {
    private readonly steps: Step[]

    constructor(...steps: Step[]) {
        this.steps = steps
    }

    /** Each run has its own history, so nothing is shared between runs. */
    async run(initialAnchorIds: string[] = []): Promise<PipeResult> {
        // no prototype, so an anchorId such as "constructor" is just a key
        const chronologicalRetrievalMap: Record<string, AnyRetrievedAnchor[]> = Object.create(null)
        let anchorIds = [...initialAnchorIds]

        for (const step of this.steps) {
            const retrieved = await step.run([...anchorIds])
            for (const anchor of retrieved) {
                (chronologicalRetrievalMap[anchor.anchorId] ??= []).push(anchor)
            }
            // a Set keeps first-seen order, so the ranking survives de-duplication
            anchorIds = [...new Set(retrieved.map(x => x.anchorId))]
        }

        return { anchorIds, chronologicalRetrievalMap }
    }

    /** The steps as plain data, ready for JSON.stringify. StepCatalog.parseSteps reads it back. */
    describe(): SerializedStep[] {
        return this.steps.map(({ generatorRef, params }) => ({
            identifier: generatorRef.identifier,
            description: generatorRef.description,
            params,
        }))
    }
}
