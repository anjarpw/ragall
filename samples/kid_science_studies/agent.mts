/**
 * A small agent: a local Ollama model that answers from the lessons, and searches them only through MCP.
 * ask.mts runs it for one question, and benchmark/ for many. Importing this file does nothing by itself.
 *
 * Ragall is the tool here and the model decides: which pipe to write, whether the result is enough, when to stop.
 * Nothing repairs what the model writes. A wrong pipe goes to the server as it is, and the server's error goes back.
 */
import { join } from "node:path"
import { Client, StdioClientTransport, StreamableHTTPClientTransport } from "../../nodejs/src/samples/mcp/client.js"
import { TRACE_META } from "../../nodejs/src/libraries/mcp/index.js"
import type { StepTrace } from "../../nodejs/src/libraries/pipe/index.js"
import { ollamaChat, type Chat, type ChatMessage, type ChatTiming } from "./ollama.mjs"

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

/** As clear as what the server teaches the composing agent, or the comparison of the two would not be fair. */
const fixedInstructions = `
Short science lessons for children, in English.

ALWAYS call "search_lessons" before you reply, with the whole question. You cannot know what the lessons have without searching.
- Leave "level" and "topic" out, unless the question itself says which to use: the answer may be in another topic.
- Leave "topK" out.
- An empty result means that no lesson is about it.
- If the lessons found do not answer the question, search one more time with other words. Then say so: do not answer from memory.
`.trim()

/** composed: it writes its own pipes. fixed: it can only fill in "search_lessons". */
export type AgentKind = "composed" | "fixed"

export type Timed = {
    startedAt: string    // ISO
    milliseconds: number
}

/** One answer of the model. */
export type ModelTurn = Timed & {
    timing?: ChatTiming // what Ollama says about it
    calls: string[]     // the tools it called. Empty when it answered
}

/** A lesson as the model was given it. */
export type ReadLesson = {
    file: string
    rank?: number // of the reranker, from -1 to 1. Not set when nothing reranked it
    text: string
    cut?: boolean // true when the result was too long, so that the model saw only the beginning of this text, or nothing
}

/** One tool call, with the time it took until its result was back. */
export type AgentStep = Timed & {
    tool: string
    args: Record<string, unknown>
    error?: string
    files?: string[] // the lessons it gave, best first. Not set for a tool that gives none
    note?: string    // what the server warns of, e.g. that the pipe loaded no text, so it added some
    withoutText?: boolean // true when the lessons came without their text: the model cannot answer from them
    context?: ReadLesson[] // the texts that the model was given, best first
    trace?: StepTrace[] // the steps of a pipe, as the server measured them
}

export type AgentRun = {
    question: string
    kind: AgentKind
    model: string
    turns: ModelTurn[]
    steps: AgentStep[]
    files: string[] // of the last search that found any
    answer: string  // empty when it used all of its turns, or was not asked for one
    searchOnly?: boolean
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
    /** Stops after the first search that works, without an answer: much faster, to measure only what is found. */
    searchOnly?: boolean
    contextTokens?: number
    chat?: Chat
    onStep?: (step: AgentStep) => void
    onTurn?: (turn: ModelTurn) => void
}

export async function ask(client: Client, question: string, options: AskOptions = {}): Promise<AgentRun> {
    const { kind = "composed", model = AGENT_MODEL, searchOnly = false, maxTurns = searchOnly ? 4 : 10, contextTokens = CONTEXT_TOKENS, chat = ollamaChat, onStep, onTurn } = options
    const started = Date.now()

    const tools = (await client.listTools()).tools
        // only "pipe": with the lookup tools too, a small model spends its turns on them instead of on the pipeline it is taught
        .filter(({ name }) => name === (kind === "fixed" ? "search_lessons" : "pipe"))
        .map(({ name, description = "", inputSchema }) => ({
            type: "function" as const,
            function: {
                name,
                // the whole guide is in this description too, for clients that show it. Here it would only fill the context
                description: name === "pipe" ? "Runs the steps of a search. It is your only tool: write the pipe as the examples show." : description,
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
                : `${fixedInstructions}\n${answerRules}`,
        },
        { role: "user", content: question },
    ]

    const turns: ModelTurn[] = []
    const steps: AgentStep[] = []
    let answer = ""
    for (let turn = 0; turn < maxTurns; turn++) {
        const time = stopwatch()
        const { message, timing } = await chat({
            model, messages, tools,
            think: THINK,
            // some models penalize repetition by default, but the JSON of a pipe has to repeat its keys
            options: { temperature: 0, presence_penalty: 0, num_ctx: contextTokens },
        })
        const modelTurn: ModelTurn = {
            ...time(), ...(timing ? { timing } : {}), calls: message.tool_calls?.map(call => call.function.name) ?? [],
        }
        turns.push(modelTurn)
        onTurn?.(modelTurn)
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
        const last = steps.at(-1)
        if (searchOnly && last && isSearch(last) && last.error === undefined && !last.withoutText) {
            break
        }
    }

    return {
        question, kind, model: nameOf(model), turns, steps, answer, ...(searchOnly ? { searchOnly } : {}),
        files: steps.filter(({ files }) => files !== undefined && files.length > 0).at(-1)?.files ?? [],
        seconds: (Date.now() - started) / 1000,
    }
}

export async function callTool(client: Client, tool: string, args: Record<string, unknown>): Promise<{ step: AgentStep, text: string }> {
    const time = stopwatch()
    let text: string
    let failed: boolean
    let trace: StepTrace[] | undefined
    try {
        const result = await client.callTool({ name: tool, arguments: args })
        const [content] = result.content
        text = content?.type === "text" ? content.text : ""
        failed = result.isError === true
        trace = result._meta?.[TRACE_META] as StepTrace[] | undefined
    } catch (error) { // e.g. a tool that does not exist
        text = error instanceof Error ? error.message : String(error)
        failed = true
    }
    const timed = time()
    if (failed) {
        return { step: { tool, args, ...timed, error: text }, text: `error: ${text}` }
    }
    if (!SEARCH_TOOLS.includes(tool)) {
        return { step: { tool, args, ...timed }, text }
    }
    const { anchors, lessons, note } = JSON.parse(text) as {
        note?: string
        anchors?: { sourceKey: string, source?: string, retrieval?: { method: string, rank?: number } }[]
        lessons?: { file: string, text: string, rank: number }[]
    }
    const files = anchors?.map(anchor => anchor.sourceKey) ?? lessons?.map(lesson => lesson.file) ?? []
    const withoutText = anchors !== undefined && anchors.length > 0 && anchors.every(({ source }) => source === undefined)
    const context = [
        ...(anchors ?? []).flatMap(({ sourceKey, source, retrieval }) => source === undefined ? []
            : [readLesson(text, sourceKey, source, retrieval?.method === "rerank" ? retrieval.rank : undefined)]),
        ...(lessons ?? []).map(lesson => readLesson(text, lesson.file, lesson.text, lesson.rank)),
    ]
    return {
        step: { tool, args, ...timed, files, ...(context.length > 0 ? { context } : {}), ...(note ? { note } : {}), ...(withoutText ? { withoutText } : {}), ...(trace ? { trace } : {}) },
        text: withoutText ? JSON.stringify({ note, lessons: files }) : text, // the rest is of no use without the texts
    }
}

/** result: the whole answer of the tool, of which the model is given only what cut() leaves. */
function readLesson(result: string, file: string, text: string, rank: number | undefined): ReadLesson {
    const written = JSON.stringify(text)
    const isCut = result.indexOf(written) + written.length > MAX_RESULT_LENGTH
    return { file, ...(rank === undefined ? {} : { rank }), text, ...(isCut ? { cut: true } : {}) }
}

/** Starts now. The function it gives tells when that was and how long ago. */
function stopwatch(): () => Timed {
    const startedAt = new Date().toISOString()
    const started = performance.now()
    return () => ({ startedAt, milliseconds: Math.round(performance.now() - started) })
}

function cut(text: string): string {
    return text.length <= MAX_RESULT_LENGTH ? text : `${text.slice(0, MAX_RESULT_LENGTH)}\n[cut: ask for fewer results]`
}
