import { z } from "zod"

/** The param shared by every step that can search either everything or only the previous step's anchors. */
export const basedOnPrevious = z.boolean().describe(`
    true searches only within the previous step's anchors (and finds nothing when there are none);
    false searches everything.
`)

export const topK = (defaultValue: number) => z.number().int().positive().default(defaultValue)
    .describe("The most anchors to return.")

export const andOr = (defaultValue: "AND" | "OR") => z.enum(["AND", "OR"]).default(defaultValue)
    .describe(`"AND" needs all of them to match, "OR" any of them.`)
