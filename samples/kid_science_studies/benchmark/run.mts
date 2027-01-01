/**
 * Compares ways of searching the lessons on the questions of questions.mts. From nodejs/:
 *
 *     npm run sample:kids:bench                               the searches without an LLM: seconds
 *     npm run sample:kids:bench:fixed                         the agent, with one fixed pipeline as its tool
 *     npm run sample:kids:bench:composed                      the agent, writing its own pipes
 *     npm run sample:kids:bench:composed -- --repeat 3 --url http://127.0.0.1:8787/mcp
 *
 * An agent stops as soon as it has found lessons, because only those are measured. With --answers it also writes its answer,
 * which takes about twice as long, and is only needed to read the answers.
 *
 * Every run writes its raw results to results/, then RESULTS.md from all that is there. An agent run that was stopped
 * continues where it was, if the model is the same. --fresh starts it over.
 * In PowerShell, write npm.cmd instead of npm: otherwise the options after "--" are lost.
 */
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { tokenize } from "../../../nodejs/src/ingestion/seeding/index.js"
import type { SerializedStep } from "../../../nodejs/src/libraries/pipe/index.js"
import { AGENT_NAME, ask, connect, type AgentRun } from "../agent.mjs"
import { isRanked, LessonStore, NEUTRAL_SCORE } from "../retrieval.mjs"
import { cutoffsFrom, type Scored } from "./cutoff.mjs"
import { QUESTIONS } from "./questions.mjs"
import { report, type SearchName, type SearchResult } from "./report.mjs"

const RESULTS_DIR = join(import.meta.dirname, "results")
const TOP = 10        // how many lessons of each result are looked at
const SEARCH_CONTEXT = 8192 // tokens. Without the answer no lessons are read, and a smaller context leaves more room on a GPU
const CANDIDATES = 20 // how many each search gives to the merge, and the merge to the reranker

const { values } = parseArgs({
    options: {
        agent: { type: "string" },
        repeat: { type: "string", default: "1" },
        url: { type: "string" },
        answers: { type: "boolean", default: false },
        fresh: { type: "boolean", default: false },
    },
})

/** A search that sees only the question, as an application without an LLM does. */
const SEARCHES: Record<SearchName, (question: string) => SerializedStep[]> = {
    vector: question => [step("vector", { query: question, topK: TOP, method: "COMPUTE", basedOnPrevious: false })],
    bm25: question => [step("bm25", { keywords: tokenize(question), topK: TOP, basedOnPrevious: false })],
    hybrid: question => [hybrid(question)],
    "hybrid + rerank": question => [hybrid(question), step("rerank", { query: question, topK: CANDIDATES })],
}

function step(identifier: string, params: Record<string, unknown>): SerializedStep {
    return { identifier, description: "", params }
}

function hybrid(question: string): SerializedStep {
    return step("merge", {
        pipes: {
            meaning: [step("vector", { query: question, topK: CANDIDATES, method: "COMPUTE", basedOnPrevious: false })],
            keywords: [step("bm25", { keywords: tokenize(question), topK: CANDIDATES, basedOnPrevious: false })],
        },
        merger: step("rrf", {}),
        topK: CANDIDATES,
    })
}

/** The cross-encoder's raw score: the reverse of what CrossEncoderReranker does. */
function scoreOf(rank: number): number {
    return 2 * Math.atanh(rank) + NEUTRAL_SCORE
}

async function save(name: string, value: unknown): Promise<void> {
    await mkdir(RESULTS_DIR, { recursive: true })
    await writeFile(join(RESULTS_DIR, name), `${JSON.stringify(value, null, 2)}\n`)
}

async function load<T>(name: string): Promise<T | undefined> {
    const file = join(RESULTS_DIR, name)
    return existsSync(file) ? JSON.parse(await readFile(file, "utf8")) as T : undefined
}

async function runSearches(): Promise<void> {
    const store = new LessonStore()
    try {
        await store.run(SEARCHES["hybrid + rerank"]("warm up")) // so that loading the models is not timed
        const results: SearchResult[] = []
        const scored: Scored[] = []
        for (const search of Object.keys(SEARCHES) as SearchName[]) {
            for (const { id, question } of QUESTIONS) {
                const started = performance.now()
                const { anchorIds, chronologicalRetrievalMap } = await store.run(SEARCHES[search](question))
                const milliseconds = performance.now() - started
                const last = anchorIds.map(anchorId => chronologicalRetrievalMap[anchorId]!.at(-1)!)
                const found = last.map(anchor => anchor.sourceKey.replace(/\.md$/, ""))
                results.push({ search, id, found: found.slice(0, TOP), milliseconds: Math.round(milliseconds * 10) / 10 })
                scored.push(...last.filter(isRanked).map(({ sourceKey, retrieval }) =>
                    ({ id, lesson: sourceKey.replace(/\.md$/, ""), score: scoreOf(retrieval.rank) })))
            }
        }
        await save("searches.json", results)
        if (!process.env.RERANKER || process.env.RERANKER === "cross-encoder") { // another reranker has no raw scores
            await save("cutoff.json", cutoffsFrom(scored, QUESTIONS))
        }
    } finally {
        store.close()
    }
}

export type AgentResult = { id: string, attempt: number, run: AgentRun }

async function runAgent(kind: AgentRun["kind"], repeat: number): Promise<void> {
    const file = `agent-${kind}.json`
    const stored = values.fresh ? undefined : await load<{ model: string, answers: boolean, results: AgentResult[] }>(file)
    if (stored && stored.model !== AGENT_NAME) {
        throw new Error(`results/${file} is from ${stored.model}: add --fresh to replace it with ${AGENT_NAME}`)
    }
    if (stored && stored.answers !== values.answers) {
        throw new Error(`results/${file} was made ${stored.answers ? "with" : "without"} --answers: add --fresh to replace it`)
    }
    const results = stored?.results ?? []

    const client = await connect(values.url)
    try {
        for (let attempt = 1; attempt <= repeat; attempt++) {
            for (const { id, question } of QUESTIONS) {
                if (results.some(result => result.id === id && result.attempt === attempt)) {
                    continue
                }
                const run = await ask(client, question, { kind, ...(values.answers ? {} : { searchOnly: true, contextTokens: SEARCH_CONTEXT }) })
                // without the texts: they are in source/, and would make the file many times larger
                results.push({ id, attempt, run: { ...run, steps: run.steps.map(({ context, ...step }) => step) } })
                await save(file, { model: AGENT_NAME, answers: values.answers, results }) // after each one: a run can take hours
                console.log(`${id} #${attempt}: ${run.steps.length} calls, ${run.seconds.toFixed(0)} s, ${run.files.slice(0, 5).join(", ") || "no lessons"}`)
            }
        }
    } finally {
        await client.close()
    }
}

const { agent } = values
const repeat = Number(values.repeat)
if (!Number.isInteger(repeat) || repeat < 1) {
    throw new Error(`--repeat must be a positive integer, got ${values.repeat}`)
}
if (agent === undefined) {
    await runSearches()
} else if (agent === "fixed" || agent === "composed") {
    await runAgent(agent, repeat)
} else {
    throw new Error(`--agent must be "fixed" or "composed", got "${agent}"`)
}

const text = report({
    searches: await load("searches.json"),
    cutoff: await load("cutoff.json"),
    fixed: await load("agent-fixed.json"),
    composed: await load("agent-composed.json"),
})
await writeFile(join(import.meta.dirname, "RESULTS.md"), text)
console.log(`\n${text}`)
