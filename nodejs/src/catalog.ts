import { z } from "zod"
import { Pipe, type PipeFunc, type RunPipe } from "./pipe.js"


export type CatalogEntry = {
    description: string // what the step is good and bad at
    paramsSchema: z.ZodObject<any>
    generatePipe: (params: any) => RunPipe
}

export type PipeFuncCatalog = Record<string, CatalogEntry>

export type StepRequest = { op: string, params?: unknown }

/** Types `generatePipe`'s params from the schema. Use z.strictObject to reject unknown params. */
export function defineStep<S extends z.ZodObject<any>>(entry: {
    description: string
    paramsSchema: S
    generatePipe: (params: z.infer<S>) => RunPipe
}): CatalogEntry {
    return entry
}

/** Validates the params, then builds the step. Error messages are meant to be read by an LLM. */
export function createPipeFunc(catalog: PipeFuncCatalog, op: string, params: unknown = {}): PipeFunc {
    const entry = Object.hasOwn(catalog, op) ? catalog[op] : undefined
    if (!entry) {
        throw new Error(`unknown step "${op}". Available: ${Object.keys(catalog).join(", ")}`)
    }

    const parsed = entry.paramsSchema.safeParse(params)
    if (!parsed.success) {
        const problems = parsed.error.issues
            .map(issue => `${issue.path.join(".") || "params"}: ${issue.message}`)
            .join("; ")
        throw new Error(`invalid params for "${op}": ${problems}`)
    }

    const validParams = parsed.data as Record<string, unknown>
    return {
        identifier: op,
        paramNames: Object.keys(entry.paramsSchema.shape), // order of declaration in the schema
        params: validParams,
        runPipe: entry.generatePipe(validParams),
    }
}

export function createPipe(catalog: PipeFuncCatalog, steps: StepRequest[]): Pipe {
    return new Pipe(...steps.map(step => createPipeFunc(catalog, step.op, step.params)))
}

export type StepDescription = {
    op: string
    description: string
    inputSchema: Record<string, unknown> // JSON Schema of the params
}

/** For the MCP `describe_ops` tool. Needs Zod 4. */
export function describeCatalog(catalog: PipeFuncCatalog): StepDescription[] {
    return Object.entries(catalog).map(([op, entry]) => ({
        op,
        description: entry.description,
        inputSchema: z.toJSONSchema(entry.paramsSchema, { io: "input" }) as Record<string, unknown>,
    }))
}
