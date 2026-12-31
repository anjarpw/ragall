/**
 * Can the model write the pipeline at all? Run this before the benchmark, and before you change model. From nodejs/:
 *
 *     npm run sample:kids:bench:compose            with the instructions of the server, which teach one pipeline
 *     npm run sample:kids:bench:compose:untaught   with only the guide, which explains every step: slower
 *
 * For each practice question the model writes one pipe. If the server refuses it, it gets the error and one more try. It does
 * not answer the question, so this is much faster than the benchmark. It writes COMPOSE.md, and every pipe to results/.
 */
import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { SerializedStep } from "../../../nodejs/src/libraries/pipe/index.js"
import { AGENT_MODEL, AGENT_NAME, callTool, connect, CONTEXT_TOKENS, THINK } from "../agent.mjs"
import { ollamaChat, type ChatMessage } from "../ollama.mjs"
import { PRACTICE, problemsOf } from "./composition.mjs"

const TRIES = 2

type Try = { args?: Record<string, unknown>, error?: string } // no args: it did not call the tool
type Result = { id: string, question: string, seconds: number, tries: Try[], problems: string[], missing: string[] }
type Results = Partial<Record<"taught" | "untaught", { model: string, results: Result[] }>>

const way = process.argv.includes("--untaught") ? "untaught" : "taught"
const resultsFile = join(import.meta.dirname, "results/compose.json")

const client = await connect()
const results: Result[] = []
try {
    const { tools } = await client.listTools()
    const pipe = tools.find(({ name }) => name === "pipe")!
    const system = way === "taught" ? client.getInstructions() ?? "" : (await callTool(client, "pipe_guide", {})).text

    for (const practice of PRACTICE) {
        const started = Date.now()
        const messages: ChatMessage[] = [
            { role: "system", content: `${system}\n\nCall "pipe" now, to find the lessons for the question. Do not answer it.` },
            { role: "user", content: practice.question },
        ]
        const tries: Try[] = []
        let problems = ["no valid pipe"]
        let missing = practice.expected
        while (tries.length < TRIES) {
            const { message } = await ollamaChat({
                model: AGENT_MODEL, messages, think: THINK,
                tools: [{ type: "function", function: { name: "pipe", description: "Runs the steps of a search.", parameters: pipe.inputSchema } }],
                options: { temperature: 0, presence_penalty: 0, num_ctx: CONTEXT_TOKENS },
            })
            messages.push(message)
            const args = message.tool_calls?.[0]?.function.arguments
            if (!args) {
                tries.push({ error: `it called no tool, but wrote: ${message.content.slice(0, 300)}` })
                messages.push({ role: "user", content: "Call the tool \"pipe\"." })
                continue
            }
            const { step, text } = await callTool(client, "pipe", args)
            tries.push(step.error === undefined ? { args } : { args, error: step.error })
            if (step.error === undefined) {
                problems = problemsOf(args.steps as SerializedStep[], practice)
                missing = practice.expected.filter(name => !step.files?.includes(`${name}.md`))
                break
            }
            messages.push({ role: "tool", tool_name: "pipe", content: text })
        }
        const result = { id: practice.id, question: practice.question, seconds: (Date.now() - started) / 1000, tries, problems, missing }
        results.push(result)
        console.log(`${result.id}: ${verdict(result)} (${result.seconds.toFixed(0)} s)`)
    }
} finally {
    await client.close()
}

const all: Results = existsSync(resultsFile) ? JSON.parse(await readFile(resultsFile, "utf8")) as Results : {}
all[way] = { model: AGENT_NAME, results }
await mkdir(join(import.meta.dirname, "results"), { recursive: true })
await writeFile(resultsFile, `${JSON.stringify(all, null, 2)}\n`)
const text = report(all)
await writeFile(join(import.meta.dirname, "COMPOSE.md"), text)
console.log(`\n${text}`)

function isRight({ tries, problems }: Result): boolean {
    return tries.length === 1 && problems.length === 0
}

function verdict(result: Result): string {
    const { tries, problems, missing } = result
    return [
        ...(tries.length > 1 ? [`first try failed: ${tries[0]!.error}`] : []),
        ...problems,
        ...(missing.length > 0 ? [`did not find ${missing.join(", ")}`] : []),
    ].join("; ") || "right"
}

function report(all: Results): string {
    const share = (results: Result[], test: (result: Result) => boolean) => `${results.filter(test).length} of ${results.length}`
    const sections = Object.entries(all).map(([way, { model, results }]) => `## ${way === "taught" ? "Taught: the server's instructions" : "Untaught: only the guide"}

${model}, ${(results.reduce((sum, { seconds }) => sum + seconds, 0) / results.length).toFixed(0)} seconds per question.

| | |
| --- | --- |
| Valid at the first try | ${share(results, ({ tries }) => tries.length === 1 && tries[0]!.error === undefined)} |
| **Valid at once, and the whole pipeline** | **${share(results, isRight)}** |
| Finds every expected lesson | ${share(results, ({ missing }) => missing.length === 0)} |

| Question | Result |
| --- | --- |
${results.map(result => `| ${result.question} | ${verdict(result).replaceAll("|", "\\|").replaceAll("\n", " ").slice(0, 300)} |`).join("\n")}
`)
    return `# Can the model write the pipeline?

Written by \`compose.mts\`: do not edit. The pipeline: tags, keywords and meaning side by side in a \`merge\`, then a \`rerank\`. With
a vector search for each thing that is asked, and a filter first if the question has a limit. The pipes are in \`results/compose.json\`.

${sections.join("\n")}`
}
