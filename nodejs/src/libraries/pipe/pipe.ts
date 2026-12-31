import type { z } from "zod"
import type { Merger } from "../../contracts/index.js"
import type { MergerGenerator, Sample, StepGenerator } from "../generator/index.js"
import type { AnyRetrievedAnchor } from "../../models/index.js"
import { traceStep } from "./trace.js"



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


/**
 * A registry of step and merger types, by identifier. Fill it during startup.
 *
 * A generator is a type, but one that already holds its repositories. So a catalog belongs to one store:
 * use instance() when the process has one, and create() for each when it has several.
 */
export class StepCatalog {
    private static singleton: StepCatalog | undefined

    // key: identifier. No prototype, so a name such as "constructor" is not found by accident
    private readonly generators: Record<string, StepGenerator<any>> = Object.create(null)

    private readonly mergers: Record<string, MergerGenerator<any>> = Object.create(null)

    private constructor() { }

    /** A catalog of its own, which shares nothing with instance(). Give it to Merge and Exclude too. */
    static create(): StepCatalog {
        return new StepCatalog()
    }

    /** The catalog that the whole process shares. */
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
            serialized: { identifier, description: generator.getDescription(), params: parsed },
        }
    }

    /**
     * The first sample of each of the registered steps that need, or do not need, an earlier step, in registration order.
     * Samples that name other steps are left out, so that building one from these cannot go in circles.
     */
    sampleSteps(needsPrevious: boolean): Sample[] {
        return this.list()
            .filter(generator => generator.needsPrevious === needsPrevious && !generator.hasComposedSamples)
            .flatMap(generator => generator.samples.slice(0, 1))
    }

    /** The identifiers of the steps that can load the text, in registration order. */
    textSteps(): string[] {
        return this.list().filter(({ loadsText }) => loadsText).map(({ identifier }) => identifier)
    }

    /**
     * Everything an LLM needs to write a pipe: the function to call with its SerializedStep[],
     * how pipes work, then every registered step and merger with its params, in registration order.
     * functionName: the name the LLM calls the pipe by, e.g. its tool name.
     */
    generateProceduralContext(functionName = "pipe"): string {
        const section = (title: string, generators: { getDescription(functionName: string): string }[]) =>
            [`## ${title}`, ...(generators.length > 0 ? generators.map(g => g.getDescription(functionName)) : ["None available."])]

        // a pipe of registered steps only: one that searches, then one that works on what it found
        const example = [...this.sampleSteps(false).slice(0, 1), ...this.sampleSteps(true).slice(0, 1)]

        return [
            pipeGuide(functionName, example, this.textSteps()),
            ...section("Steps", this.list()),
            ...(this.listMergers().length > 0 ? section("Mergers", this.listMergers()) : []),
        ].join("\n\n")
    }
}


/** The general part of generateProceduralContext(). The steps and mergers add their own details. */
const pipeGuide = (functionName: string, example: Sample[], textSteps: string[]) => `
# How to write a pipe

A pipe retrieves anchors (pieces of documents) in several steps. To run one, call:

    ${functionName}(steps: SerializedStep[])

    type SerializedStep = {
        identifier: string               // one of the steps listed below
        params: Record<string, unknown>  // its params, as listed below; {} when it takes none
        description?: string             // ignored: leave it out
    }

For example:

${exampleCall(functionName, example)}

- The steps run in order. Each step receives the anchors returned by the step before it, best first,
  and returns its own anchors, best first. The first step receives no anchors, unless some are given to the pipe.
- The result of the pipe is what its last step returns.${textRule(textSteps)}
- A step with basedOnPrevious true works only within the anchors it receives, and returns nothing when it
  receives none. With basedOnPrevious false, it searches everything and ignores what it receives.
- Steps that do not take basedOnPrevious say in their description whether they need anchors from an earlier step.
- Always give "params". Inside it, give every param marked (required); the others may be left out,
  and then take their default.
- Use only the identifiers and params listed below.
- Some steps take other steps in their params, e.g. a list of pipes. Write those steps the same way, as
  SerializedStep. Each nested pipe receives the same anchors as the step that contains it.
- A merger is not a step: use it only in a step param that asks for one, as {"identifier", "params"}.
- If a pipe is invalid, the error says which step and which param is wrong. Fix that and try again.
`.trim()


/** Easily forgotten, and then the result is of no use to an LLM: so it is said here, and not only by each step. */
function textRule(textSteps: string[]): string {
    if (textSteps.length === 0) {
        return ""
    }
    const names = textSteps.map(identifier => JSON.stringify(identifier)).join(" or ")
    return `
- ALWAYS end the pipe with ${names}: only these load the text. A search, or a merge of searches, only tells which
  anchors match. Without their text you cannot answer from them. It goes after the other steps, not inside a nested pipe.`
}


/** A call with one step per line. With no samples registered, only the shape is shown. */
function exampleCall(functionName: string, example: Sample[]): string {
    const lines = example.length > 0
        ? example.map(step => JSON.stringify(step))
        : ['{ "identifier": "<a step>", "params": { ... } }', '{ "identifier": "<another step>", "params": { ... } }']
    return `${functionName}([\n  ${lines.join(",\n  ")}\n])`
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
            const retrieved = await traceStep(step.generatorRef.identifier, () => step.run([...anchorIds]))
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
            description: generatorRef.getDescription(),
            params,
        }))
    }
}
