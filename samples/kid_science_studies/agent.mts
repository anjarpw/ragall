/**
 * A small agent: a local Ollama model that answers from the lessons, and searches them only through MCP.
 * ask.mts runs it for one question, and benchmark/ for many. Importing this file does nothing by itself.
 *
 * Ragall is the tool here and the model decides: which pipe to write, whether the result is enough, when to stop.
 * Nothing repairs what the model writes. A wrong pipe goes to the server as it is, and the server's error goes back.
 */
import { join } from "node:path"
import { Client, StdioClientTransport, StreamableHTTPClientTransport } from "../../nodejs/src/samples/mcp/client.js"
import { ollamaChat, type Chat, type ChatMessage } from "./ollama.mjs"

/** It must support tools. This one is small, to be fast. A larger one may write better pipes. */
export const AGENT_MODEL = process.env.OLLAMA_AGENT_MODEL || "qwen3:4b-instruct"
export const THINK = process.env.OLLAMA_THINK === "true" // much slower, so only when asked for

/** The model as results name it: with and without thinking are not the same agent. */
export const AGENT_NAME = nameOf(AGENT_MODEL)
export const CONTEXT_TOKENS = Number(process.env.OLLAMA_NUM_CTX) || 16384
const MAX_RESULT_LENGTH = 20_000 // characters of one tool result: 8 lessons fit

/** What the model must answer when the lessons do not have it, so that a program can tell. */
export const NOT_FOUND = "NOT IN THE LESSONS"

export function nameOf(model: string): string {
    return THINK ? `${model} (thinking)` : model
}

export const answerRules = `
Answer the question only from the lessons that were found, in at most 5 sentences, and name the lessons you used.
If they do not have the answer, reply with exactly: ${NOT_FOUND}`

/** composed: it writes its own pipes. fixed: it can only fill in "search_lessons". */
export type AgentKind = "composed" | "fixed"

export type AgentStep = {
    tool: string
    args: Record<string, unknown>
    error?: string
    files?: string[] // the lessons it gave, best first. Not set for a tool that gives none
}

export type AgentRun = {
    question: string
    kind: AgentKind
    model: string
    steps: AgentStep[]
    files: string[] // of the last search that found any
    answer: string  // empty when it used all of its turns
    seconds: number
}

const SEARCH_TOOLS = ["pipe", "search_lessons"]

export function isSearch({ tool }: AgentStep): boolean {
    return SEARCH_TOOLS.includes(tool)
}

/** Connects to the server at url, or without one starts mcp.mts. */
export async function connect(url?: string): Promise<Client> {
    const client = new Client({ name: "kid-science-agent", version: "1.0.0" })
    if (url !== undefined) {
        const headers = process.env.MCP_TOKEN ? { authorization: `Bearer ${process.env.MCP_TOKEN}` } : undefined
        await client.connect(new StreamableHTTPClientTransport(new URL(url), headers ? { requestInit: { headers } } : {}))
        return client
    }
    await client.connect(new StdioClientTransport({
        command: process.execPath, // node
        args: [
            join(import.meta.dirname, "../../nodejs/node_modules/tsx/dist/cli.mjs"),
            join(import.meta.dirname, "mcp.mts"),
            "--fixed-search",
        ],
        env: Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined)),
        stderr: "ignore",
    }))
    return client
}

export type AskOptions = {
    kind?: AgentKind
    model?: string
    maxTurns?: number
    chat?: Chat
    onStep?: (step: AgentStep) => void
}

export async function ask(client: Client, question: string, options: AskOptions = {}): Promise<AgentRun> {
    const { kind = "composed", model = AGENT_MODEL, maxTurns = 10, chat = ollamaChat, onStep } = options
    const started = Date.now()

    const tools = (await client.listTools()).tools
        .filter(({ name }) => (name === "search_lessons") === (kind === "fixed"))
        .map(({ name, description = "", inputSchema }) => ({
            type: "function" as const,
            function: {
                name,
                // the whole guide is in this description too, for clients that show it. Here it would only fill the context
                description: name === "pipe" ? `Runs a pipe: the steps of a search, as "pipe_guide" explains.` : description,
                parameters: inputSchema,
            },
        }))
    if (tools.length === 0) {
        throw new Error(`the server has no tools for the ${kind} agent: start it with --fixed-search`)
    }

    const messages: ChatMessage[] = [
        {
            role: "system",
            content: kind === "composed"
                ? `${client.getInstructions() ?? ""}\n${answerRules}`
                : `Find short science lessons for children with "search_lessons". You may search again, differently.\n${answerRules}`,
        },
        { role: "user", content: question },
    ]

    const steps: AgentStep[] = []
    let answer = ""
    for (let turn = 0; turn < maxTurns; turn++) {
        const message = await chat({
            model, messages, tools,
            think: THINK,
            // some models penalize repetition by default, but the JSON of a pipe has to repeat its keys
            options: { temperature: 0, presence_penalty: 0, num_ctx: CONTEXT_TOKENS },
        })
        messages.push(message)
        if (!message.tool_calls?.length) {
            answer = message.content.trim()
            break
        }
        for (const { function: { name, arguments: args } } of message.tool_calls) {
            const { step, text } = await callTool(client, name, args ?? {})
            steps.push(step)
            onStep?.(step)
            messages.push({ role: "tool", tool_name: name, content: cut(text) })
        }
    }

    return {
        question, kind, model: nameOf(model), steps, answer,
        files: steps.filter(({ files }) => files !== undefined && files.length > 0).at(-1)?.files ?? [],
        seconds: (Date.now() - started) / 1000,
    }
}

export async function callTool(client: Client, tool: string, args: Record<string, unknown>): Promise<{ step: AgentStep, text: string }> {
    let text: string
    let failed: boolean
    try {
        const result = await client.callTool({ name: tool, arguments: args })
        const [content] = result.content
        text = content?.type === "text" ? content.text : ""
        failed = result.isError === true
    } catch (error) { // e.g. a tool that does not exist
        text = error instanceof Error ? error.message : String(error)
        failed = true
    }
    if (failed) {
        return { step: { tool, args, error: text }, text: `error: ${text}` }
    }
    if (!SEARCH_TOOLS.includes(tool)) {
        return { step: { tool, args }, text }
    }
    const { anchors, lessons } = JSON.parse(text) as { anchors?: { sourceKey: string }[], lessons?: { file: string }[] }
    return { step: { tool, args, files: anchors?.map(anchor => anchor.sourceKey) ?? lessons?.map(lesson => lesson.file) ?? [] }, text }
}

function cut(text: string): string {
    return text.length <= MAX_RESULT_LENGTH ? text : `${text.slice(0, MAX_RESULT_LENGTH)}\n[cut: ask for fewer results]`
}

/** The run as Markdown: the question, each call with what it gave, and the answer. */
export function transcript(run: AgentRun): string {
    const shown = ({ tool, args, error, files }: AgentStep, i: number) => [
        `### ${i + 1}. \`${tool}\``,
        `\`\`\`json\n${JSON.stringify(args, null, 2)}\n\`\`\``,
        error !== undefined ? `Error: ${error}`
            : files === undefined ? "Read by the agent."
            : files.length === 0 ? "No lessons."
            : files.map((file, rank) => `${rank + 1}. ${file}`).join("\n"),
    ].join("\n\n")

    return [
        `# ${run.question}`,
        `Agent: ${run.kind}. Model: ${run.model}. ${run.seconds.toFixed(0)} seconds. Written by the program, not edited.`,
        "## What it did",
        ...(run.steps.length > 0 ? run.steps.map(shown) : ["It called no tool."]),
        "## Its answer",
        run.answer || "None: it used all of its turns.",
    ].join("\n\n") + "\n"
}
