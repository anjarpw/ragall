/** Checks how a model wrote a pipe. Pure functions, and the practice questions: importing this file does nothing by itself. */
import type { SerializedStep } from "../../../nodejs/src/libraries/pipe/index.js"

export type Practice = {
    id: string
    question: string
    expected: string[]                      // lessons that it should find
    asks: number                            // how many things it asks
    limit?: { key: string, value: string }  // what it limits the search to
}

/**
 * The instructions were improved by watching a model on these, so they show whether the teaching works, not how good the
 * agent is on a new question: that is what questions.mts is for.
 * Not in questions.mts, and not the examples of the instructions: a model that only copies those fails here.
 */
export const PRACTICE: Practice[] = [
    { id: "one-1", question: "What do mushrooms eat?", expected: ["fungi-kingdom"], asks: 1 },
    { id: "one-2", question: "Why does Mars look red?", expected: ["mars"], asks: 1 },
    { id: "one-3", question: "How are mountains made?", expected: ["mountains-formation"], asks: 1 },
    { id: "two-1", question: "What makes the wind blow, and why is the Sun so hot?", expected: ["weather-wind", "sun"], asks: 2 },
    { id: "two-2", question: "How do frogs grow up, and how do plants live in the desert?", expected: ["animal-reptiles-amphibians", "ecosystem-desert"], asks: 2 },
    { id: "two-3", question: "Why does Mars look red, and how are mountains made?", expected: ["mars", "mountains-formation"], asks: 2 },
    { id: "limit-1", question: "Using only lessons for grades 4-6: what is gravity?", expected: ["gravity-orbits"], asks: 1, limit: { key: "level", value: "grades 4-6" } },
    { id: "limit-2", question: "From the Symbiosis topic only: how do parasites live?", expected: ["symbiosis-parasitism"], asks: 1, limit: { key: "topic", value: "Symbiosis" } },
    { id: "limit-3", question: "From the Food Chain topic only: how do predators catch their food?", expected: ["food-chain-predator-and-prey"], asks: 1, limit: { key: "topic", value: "Food Chain" } },
]

/** What is wrong with the shape of the pipe. Empty: it is the pipeline that the instructions teach. */
export function problemsOf(steps: SerializedStep[], { asks, limit }: Practice): string[] {
    const problems: string[] = []
    const mergeAt = steps.findIndex(({ identifier }) => identifier === "merge")
    const branches = mergeAt < 0 ? [] : Object.values(paramsOf(steps[mergeAt]!).pipes as Record<string, SerializedStep[]>)
    const inBranches = branches.flat()

    if (mergeAt < 0) {
        problems.push("no merge")
    }
    for (const identifier of ["metadata", "bm25", "vector"]) {
        if (mergeAt >= 0 && !inBranches.some(step => step.identifier === identifier)) {
            problems.push(`no ${identifier} branch`)
        }
    }
    if (mergeAt >= 0 && !steps.slice(mergeAt + 1).some(({ identifier }) => identifier === "rerank")) {
        problems.push("no rerank after the merge")
    }
    const queries = new Set(inBranches.filter(({ identifier }) => identifier === "vector").map(step => paramsOf(step).query))
    if (mergeAt >= 0 && queries.size < asks) {
        problems.push(`${queries.size} vector searches for ${asks} questions`)
    }

    const filters = mergeAt < 0 ? [] : steps.slice(0, mergeAt).filter(({ identifier }) => identifier === "metadata")
        .flatMap(step => paramsOf(step).metadataTuples as { key: string, value?: string }[])
    if (limit && !filters.some(({ key, value }) => key === limit.key && value === limit.value)) {
        problems.push(`no filter on ${limit.key} "${limit.value}"`)
    }
    if (!limit && filters.length > 0) {
        problems.push("a filter that the question does not ask for")
    }
    if (hasWaste(steps, false)) {
        problems.push("a wrong basedOnPrevious")
    }
    return problems
}

/** Whether a step throws away what was found before it, or searches what was found before it when there is nothing. */
function hasWaste(steps: SerializedStep[], isGiven: boolean): boolean {
    return steps.some((step, i) => {
        const hasPrevious = isGiven || i > 0
        const { basedOnPrevious, pipes } = paramsOf(step)
        if (typeof basedOnPrevious === "boolean" && basedOnPrevious !== hasPrevious) {
            return true
        }
        return step.identifier === "merge" && Object.values(pipes as Record<string, SerializedStep[]>).some(pipe => hasWaste(pipe, hasPrevious))
    })
}

function paramsOf(step: SerializedStep): Record<string, unknown> {
    return (step.params ?? {}) as Record<string, unknown>
}
