import { z } from "zod"
import type { Merger } from "../../contracts/index.js"
import type { Step } from "../pipe/index.js"

type Params = Record<string, unknown>

export type GeneratorConfig<T extends Params> = {
    identifier: string // e.g. "rerank"
    /** What it does, and what it is good and bad at. Write it over several lines: see text(). */
    description: string
    /**
     * Validates the params. Give each one a .describe(): getDescription() lists the params
     * with that text, their type, their constraints and their default.
     */
    availableProps: z.ZodType<T>
    /**
     * Examples, shown by getDescription(). Use a function when their params name other steps or
     * mergers: build them from what StepCatalog has, and return [] when it has too little.
     */
    samples?: ExampleSets | (() => ExampleSets)
}

type SampleParams = Record<string, unknown>
type ExampleSets = {
    description: string
    params: SampleParams
}[]

/** An example, as a caller would write it. */
export type Sample = {
    identifier: string
    params: SampleParams
}

/** What steps and mergers share: an identifier, a params schema, and a description built from both. */
export abstract class BaseGenerator<T extends Params = any> {
    readonly identifier: string
    readonly availableProps: z.ZodType<T>
    private readonly description: string
    private readonly exampleSets: GeneratorConfig<T>["samples"]

    /** Shown first in the description, e.g. "Step". */
    protected abstract readonly kind: string

    constructor(config: GeneratorConfig<T>) {
        this.identifier = config.identifier
        this.availableProps = config.availableProps
        this.description = config.description
        this.exampleSets = config.samples
    }

    /** The examples as a caller would write them, without their descriptions. */
    get samples(): Sample[] {
        return this.examples().map(({ params }) => ({ identifier: this.identifier, params }))
    }

    /** True when the samples name other steps or mergers. */
    get hasComposedSamples(): boolean {
        return typeof this.exampleSets === "function"
    }

    get paramNames(): string[] {
        return Object.keys(this.paramsSchema().properties ?? {})
    }

    /**
     * For an LLM: what this is, then each param with its constraints, then the examples.
     * functionName: the name the LLM calls a pipe by, e.g. its tool name.
     */
    getDescription(functionName = "pipe"): string {
        const params = renderProperties(this.paramsSchema(), 0)
        const examples = this.examples().map(({ description, params }) =>
            `// ${description}\n${this.renderExample(JSON.stringify({ identifier: this.identifier, params }), functionName)}`)
        return [
            [`${this.kind} "${this.identifier}"`, text(this.description)].filter(Boolean).join("\n"),
            params.length > 0 ? ["Params:", ...params].join("\n") : "Params: none.",
            ...(examples.length > 0 ? ["Examples:", ...examples] : []),
        ].join("\n\n")
    }

    /** Shows an example where it goes. json: the identifier and params. */
    protected abstract renderExample(json: string, functionName: string): string

    private examples(): ExampleSets {
        return (typeof this.exampleSets === "function" ? this.exampleSets() : this.exampleSets) ?? []
    }

    private paramsSchema(): JsonSchema {
        // "input": a param with a default is not required from the caller
        return z.toJSONSchema(this.availableProps, { io: "input", unrepresentable: "any" }) as JsonSchema
    }
}


export type StepGeneratorConfig<T extends Params> = GeneratorConfig<T> & {
    /** Builds the step. generatorRef is added for you. */
    generatePipeStep(params: T): Omit<Step<T>, "generatorRef">
    /** True when the step only works on the anchors of an earlier step. */
    needsPrevious?: boolean
    /** True when it can load the anchors' text. The guide then teaches to end a pipe with it. */
    loadsText?: boolean
}

/** Describes a kind of step and builds it. */
export class StepGenerator<T extends Params = any> extends BaseGenerator<T> {
    protected readonly kind = "Step"
    readonly needsPrevious: boolean
    readonly loadsText: boolean
    private readonly build: StepGeneratorConfig<T>["generatePipeStep"]

    constructor(config: StepGeneratorConfig<T>) {
        super(config)
        this.build = config.generatePipeStep
        this.needsPrevious = config.needsPrevious ?? false
        this.loadsText = config.loadsText ?? false
    }

    protected renderExample(json: string, functionName: string): string {
        return [`${functionName}([`, "  ...,", `  ${json},`, "  ...", "])"].join("\n")
    }

    generatePipeStep(params: T): Step<T> {
        return { ...this.build(params), generatorRef: this }
    }
}


export type MergerGeneratorConfig<T extends Params> = GeneratorConfig<T> & {
    generateMerger(params: T): Merger
}

/** Describes a way of merging ranked lists and builds the merger that does it. */
export class MergerGenerator<T extends Params = any> extends BaseGenerator<T> {
    protected readonly kind = "Merger"
    private readonly build: MergerGeneratorConfig<T>["generateMerger"]

    constructor(config: MergerGeneratorConfig<T>) {
        super(config)
        this.build = config.generateMerger
    }

    // a merger is not a step: it goes in a step param, not in a list of steps
    protected renderExample(json: string): string {
        return `merger = ${json}`
    }

    generateMerger(params: T): Merger {
        return this.build(params)
    }
}


/**
 * Lets a description be written freely in a template literal:
 * the lines of a paragraph are trimmed and joined with spaces, and a blank line starts a new paragraph.
 */
export function text(value: string): string {
    return value
        .split(/\n\s*\n/)
        .map(paragraph => paragraph.split("\n").map(line => line.trim()).filter(Boolean).join(" "))
        .filter(Boolean)
        .join("\n\n")
}


/** The part of the JSON Schema that zod produces for params. */
type JsonSchema = {
    type?: string
    description?: string
    default?: unknown
    enum?: unknown[]
    minimum?: number
    maximum?: number
    exclusiveMinimum?: number
    exclusiveMaximum?: number
    minLength?: number
    maxLength?: number
    minItems?: number
    maxItems?: number
    items?: JsonSchema | boolean // false for a tuple
    properties?: Record<string, JsonSchema>
    required?: string[]
    additionalProperties?: JsonSchema | boolean
}

/** One line per property, nested properties indented below their parent. */
function renderProperties(schema: JsonSchema, depth: number): string[] {
    const required = new Set(schema.required ?? [])
    return Object.entries(schema.properties ?? {}).flatMap(([name, property]) => {
        const type = describeType(property, depth + 1)
        const line = [`${"  ".repeat(depth)}- ${name}${required.has(name) ? " (required)" : ""}: ${type.words}.`]
        if (property.default !== undefined) {
            line.push(`Default ${JSON.stringify(property.default)}.`)
        }
        if (property.description) {
            line.push(text(property.description).replaceAll("\n\n", " "))
        }
        return [line.join(" "), ...type.children]
    })
}

/** words: e.g. "integer, greater than 0". children: the lines of nested properties. */
function describeType(schema: JsonSchema, depth: number): { words: string, children: string[] } {
    const { name, constraints, children } = typeParts(schema, depth)
    return { words: [name, ...constraints].join(", "), children }
}

function typeParts(schema: JsonSchema, depth: number): { name: string, constraints: string[], children: string[] } {
    const constraints = schema.enum ? [`one of ${schema.enum.map(value => JSON.stringify(value)).join(", ")}`] : []

    switch (schema.type) {
        case "string":
            return { name: "string", constraints: [...constraints, ...count(schema.minLength, schema.maxLength, "character")], children: [] }
        case "number":
        case "integer":
            return { name: schema.type, constraints: [...constraints, ...range(schema)], children: [] }
        case "array": {
            const item = typeParts(typeof schema.items === "object" ? schema.items : {}, depth)
            const each = item.constraints.length > 0 ? ` (each ${item.constraints.join(", ")})` : ""
            return {
                name: `list of ${item.name}s${each}`,
                constraints: count(schema.minItems, schema.maxItems, "item"),
                children: item.children,
            }
        }
        case "object": {
            const values = schema.additionalProperties
            if (typeof values === "object" && Object.keys(values).length > 0) {
                // a record: names are free, values follow a schema
                const value = describeType(values, depth)
                return { name: "object", constraints: [`each value: ${value.words}`], children: value.children }
            }
            return { name: "object", constraints, children: renderProperties(schema, depth) }
        }
        case undefined:
            return { name: "value", constraints, children: [] }
        default:
            return { name: schema.type, constraints, children: [] }
    }
}

function count(min: number | undefined, max: number | undefined, unit: string): string[] {
    const amount = (n: number) => `${n} ${unit}${n === 1 ? "" : "s"}`
    if (min !== undefined && max !== undefined) {
        return [min === max ? `exactly ${amount(min)}` : `${min} to ${amount(max)}`]
    }
    if (min !== undefined && min > 0) {
        return [`at least ${amount(min)}`]
    }
    if (max !== undefined) {
        return [`at most ${amount(max)}`]
    }
    return []
}

function range(schema: JsonSchema): string[] {
    // zod gives every integer the safe-integer bounds, which say nothing useful
    const bound = (n: number | undefined) => n === undefined || Math.abs(n) >= Number.MAX_SAFE_INTEGER ? undefined : n
    const min = bound(schema.minimum)
    const max = bound(schema.maximum)

    const words: string[] = []
    if (min !== undefined && max !== undefined) {
        words.push(`from ${min} to ${max}`)
    } else if (min !== undefined) {
        words.push(`at least ${min}`)
    } else if (max !== undefined) {
        words.push(`at most ${max}`)
    }
    if (schema.exclusiveMinimum !== undefined) {
        words.push(`greater than ${schema.exclusiveMinimum}`)
    }
    if (schema.exclusiveMaximum !== undefined) {
        words.push(`less than ${schema.exclusiveMaximum}`)
    }
    return words
}
