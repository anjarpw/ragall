/**
 * Lets a local Ollama model answer a question by composing its own searches over MCP. From nodejs/:
 *
 *     npm run sample:kids:agent -- "why do some birds leave in winter, and what causes winter?"
 *     npm run sample:kids:agent -- "what is a volcano?" --save
 *     npm run sample:kids:agent -- "what is a volcano?" --url http://127.0.0.1:8787/mcp
 *
 * --save writes the transcript to evidence/. --url uses the server of serve.mts instead of starting one.
 * To choose the model, set OLLAMA_AGENT_MODEL. To let it think first, which is slower, set OLLAMA_THINK=true.
 */
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { AGENT_NAME, ask, connect, transcript } from "./agent.mjs"

const EXAMPLE = "Why do some birds leave in winter, and what movement of the Earth causes winter?"

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { save: { type: "boolean", default: false }, url: { type: "string" } },
})
const question = positionals.join(" ") || EXAMPLE

const client = await connect(values.url)
try {
    console.log(`${AGENT_NAME}: ${question}`)
    const run = await ask(client, question, {
        onStep: ({ tool, error, files }) => console.log(`- ${tool}: ${error ?? files?.join(", ") ?? "read"}`),
    })
    const text = transcript(run)
    console.log(`\n${text}`)

    if (values.save) {
        const folder = join(import.meta.dirname, "evidence")
        const name = question.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60)
        await mkdir(folder, { recursive: true })
        await writeFile(join(folder, `${name}.md`), text)
        console.log(`saved in evidence/${name}.md`)
    }
} finally {
    await client.close()
}
