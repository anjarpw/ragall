/**
 * Lets a local Ollama model answer a question by composing its own searches over MCP. From nodejs/:
 *
 *     npm run sample:kids:agent -- "why do some birds leave in winter, and what causes winter?"
 *     npm run sample:kids:agent -- "what is a volcano?" --no-save
 *     npm run sample:kids:agent -- "what is a volcano?" --url http://127.0.0.1:8787/mcp
 *
 * It writes the transcript to evidence/, unless there is --no-save. In PowerShell, write npm.cmd instead of npm: otherwise
 * the options after "--" are lost. --url uses the server of serve.mts instead of starting one.
 * To choose the model, set OLLAMA_AGENT_MODEL. To let it think first, which is slower, set OLLAMA_THINK=true.
 */
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { AGENT_NAME, ask, connect } from "./agent.mjs"
import { duration, preview, transcript } from "./transcript.mjs"

const EXAMPLE = "Why do some birds leave in winter, and its correlation to earth movement and other factors?"

const { values, positionals } = parseArgs({
    allowPositionals: true,
    allowNegative: true,
    options: { save: { type: "boolean", default: true }, url: { type: "string" } },
})
const question = positionals.join(" ") || EXAMPLE

const client = await connect(values.url)
try {
    console.log(`${AGENT_NAME}: ${question}`)
    const run = await ask(client, question, {
        onTurn: ({ milliseconds, calls }) => console.log(`- model, ${duration(milliseconds)}: ${calls.length > 0 ? `calls ${calls.join(", ")}` : "answers"}`),
        onStep: step => {
            const { tool, milliseconds, error, files, context } = step
            console.log(`- ${tool}, ${duration(milliseconds)}: ${error ?? (context ? `gives the model ${context.length} lessons to read` : files?.join(", ") || "done")}`)
            if (context) {
                console.log(preview(step))
            }
        },
    })
    const text = transcript(run)
    console.log(`\n${text}`)

    if (values.save) {
        const folder = join(import.meta.dirname, "evidence")
        const name = question.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)
        await mkdir(folder, { recursive: true })
        const file = join(folder, `${name}.md`)
        await writeFile(file, text)
        console.log(`saved in ${file}`)
    }
} finally {
    await client.close()
}
