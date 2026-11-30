import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { z } from "zod"
import { MergerGenerator, StepGenerator, text } from "../../../src/libraries/generator/generator.js"

function step<T extends Record<string, unknown>>(availableProps: z.ZodType<T>, description = "Does things.") {
    return new StepGenerator<T>({ identifier: "s", description, availableProps, generatePipeStep: params => ({ params, run: async () => [] }) })
}

/** The lines of the params section. */
function params(availableProps: z.ZodType<Record<string, unknown>>): string[] {
    return step(availableProps).getDescription().split("\n\n")[1]!.split("\n").slice(1)
}

describe("text", () => {
    test("joins the lines of a paragraph, trimmed, with spaces", () => {
        assert.equal(text(`
            First line,
              second line.
        `), "First line, second line.")
    })

    test("keeps blank lines as paragraph breaks", () => {
        assert.equal(text("One.\n   \n\n  Two\n  more."), "One.\n\nTwo more.")
    })

    test("returns an empty string for blank input", () => {
        assert.equal(text("  \n  "), "")
    })
})

describe("getDescription", () => {
    test("starts with the kind and identifier, then the description", () => {
        const merger = new MergerGenerator({
            identifier: "m",
            description: `
                Merges.

                Second paragraph.
            `,
            availableProps: z.strictObject({}),
            generateMerger: () => ({ merge: async () => [] }),
        })
        assert.equal(merger.getDescription(), 'Merger "m"\nMerges.\n\nSecond paragraph.\n\nParams: none.')
        assert.match(step(z.strictObject({})).getDescription(), /^Step "s"\nDoes things\./)
    })

    test("lists each param with required, type, default and description", () => {
        assert.deepEqual(params(z.strictObject({
            query: z.string().describe("The text."),
            topK: z.number().int().positive().default(10).describe(`
                The most
                to return.
            `),
            flag: z.boolean().optional(),
        })), [
            "- query (required): string. The text.",
            "- topK: integer, greater than 0. Default 10. The most to return.",
            "- flag: boolean.",
        ])
    })

    test("puts a multi-paragraph param description on one line", () => {
        assert.deepEqual(params(z.strictObject({ a: z.string().describe("One.\n\nTwo.") })), ["- a (required): string. One. Two."])
    })

    test("describes string lengths", () => {
        assert.deepEqual(params(z.strictObject({
            a: z.string().min(1),
            b: z.string().min(2),
            c: z.string().max(3),
            d: z.string().min(1).max(4),
            e: z.string().length(5),
        })), [
            "- a (required): string, at least 1 character.",
            "- b (required): string, at least 2 characters.",
            "- c (required): string, at most 3 characters.",
            "- d (required): string, 1 to 4 characters.",
            "- e (required): string, exactly 5 characters.",
        ])
    })

    test("describes number ranges, leaving out the safe-integer bounds", () => {
        assert.deepEqual(params(z.strictObject({
            a: z.number().min(-1).max(1),
            b: z.number().min(0),
            c: z.number().max(9),
            d: z.number().gt(0).lt(1),
            e: z.number().int(),
        })), [
            "- a (required): number, from -1 to 1.",
            "- b (required): number, at least 0.",
            "- c (required): number, at most 9.",
            "- d (required): number, greater than 0, less than 1.",
            "- e (required): integer.",
        ])
    })

    test("lists the values of an enum", () => {
        assert.deepEqual(params(z.strictObject({ type: z.enum(["AND", "OR"]).default("OR") })), [
            '- type: string, one of "AND", "OR". Default "OR".',
        ])
    })

    test("describes lists, with the constraints of their items", () => {
        assert.deepEqual(params(z.strictObject({
            a: z.array(z.string().min(1)).min(1),
            b: z.array(z.number()).min(0).max(3),
            c: z.array(z.enum(["x", "y"])),
        })), [
            "- a (required): list of strings (each at least 1 character), at least 1 item.",
            "- b (required): list of numbers, 0 to 3 items.",
            '- c (required): list of strings (each one of "x", "y").',
        ])
    })

    test("indents the properties of nested objects, in lists and records too", () => {
        const item = z.strictObject({ key: z.string(), value: z.string().optional() })
        assert.deepEqual(params(z.strictObject({
            nested: z.strictObject({ inner: z.strictObject({ deep: z.boolean() }) }),
            list: z.array(item).min(2),
            record: z.record(z.string(), z.array(item)),
        })), [
            "- nested (required): object.",
            "  - inner (required): object.",
            "    - deep (required): boolean.",
            "- list (required): list of objects, at least 2 items.",
            "  - key (required): string.",
            "  - value: string.",
            "- record (required): object, each value: list of objects.",
            "  - key (required): string.",
            "  - value: string.",
        ])
    })

    test("describes free-form objects and values", () => {
        assert.deepEqual(params(z.strictObject({
            anyObject: z.record(z.string(), z.unknown()).default({}),
            anything: z.unknown().optional(),
        })), [
            "- anyObject: object. Default {}.",
            "- anything: value.",
        ])
    })

    test("describes a tuple as a list of values of fixed length", () => {
        assert.deepEqual(params(z.strictObject({ pair: z.tuple([z.string(), z.number()]) })), [
            "- pair (required): list of values, exactly 2 items.",
        ])
    })

    test("leaves out an empty description", () => {
        assert.equal(step(z.strictObject({}), "  ").getDescription(), 'Step "s"\n\nParams: none.')
    })
})

describe("StepGenerator", () => {
    test("adds itself as generatorRef to the step it builds", () => {
        const generator = step(z.strictObject({ n: z.number() }))
        const built = generator.generatePipeStep({ n: 1 })

        assert.equal(built.generatorRef, generator)
        assert.deepEqual(built.params, { n: 1 })
    })

    test("takes paramNames from the schema", () => {
        assert.deepEqual(step(z.strictObject({ a: z.string(), b: z.number().default(1) })).paramNames, ["a", "b"])
        assert.deepEqual(step(z.strictObject({})).paramNames, [])
        assert.deepEqual(step(z.record(z.string(), z.unknown())).paramNames, [])
    })
})

describe("MergerGenerator", () => {
    test("builds the merger from its params", async () => {
        const generator = new MergerGenerator({
            identifier: "first",
            description: "",
            availableProps: z.strictObject({ pipeKey: z.string() }),
            generateMerger: ({ pipeKey }) => ({ merge: async sorts => sorts[pipeKey] ?? [] }),
        })
        assert.deepEqual(await generator.generateMerger({ pipeKey: "y" }).merge({ x: ["1"], y: ["2"] }), ["2"])
    })
})
