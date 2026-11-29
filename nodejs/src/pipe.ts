import { z } from "zod"
import type { AnyRetrievedAnchor } from "./models/anchor.js"



/** Describes a kind of step and builds it. JSON.stringify gives what an LLM needs to see. */
export interface StepGenerator<T extends Record<string, unknown> = any> {
    identifier: string                   // e.g. "rerank"
    description: string                  // what the step is good and bad at
    paramNames: (keyof T & string)[]
    availableProps: z.ZodType<T>
    generatePipeStep(params: T): Step<T>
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


export type RunPipeStep = (previousAnchorIds: string[]) => Promise<AnyRetrievedAnchor[]>


/** The singleton registry of generators. Fill it during startup. */
export class StepCatalog {
    private static singleton: StepCatalog | undefined

    // key: identifier. No prototype, so a name such as "constructor" is not found by accident
    private readonly generators: Record<string, StepGenerator<any>> = Object.create(null)

    private constructor() { }

    static instance(): StepCatalog {
        return StepCatalog.singleton ??= new StepCatalog()
    }

    register<T extends Record<string, unknown>>(generator: StepGenerator<T>): void {
        if (generator.identifier in this.generators) {
            throw new Error(`step "${generator.identifier}" is already registered`)
        }
        this.generators[generator.identifier] = generator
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

            const parsed = generator.availableProps.safeParse(params)
            if (!parsed.success) {
                const problems = parsed.error.issues
                    .map(issue => `${issue.path.join(".") || "params"}: ${issue.message}`)
                    .join("; ")
                throw new Error(`invalid params for "${identifier}": ${problems}`)
            }
            return generator.generatePipeStep(parsed.data)
        })
    }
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
            // stop here: a search step would read an empty list as "search everything"
            if (anchorIds.length === 0) break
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
