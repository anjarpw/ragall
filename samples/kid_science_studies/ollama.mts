/** The local Ollama server, which the enricher, the reranker and the demo agent use. Importing this file does nothing. */

/** For another computer or port, set OLLAMA_URL. */
export const OLLAMA_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "")
const TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS) || 300_000 // the first call also loads the model

export type ToolCall = { function: { name: string, arguments: Record<string, unknown> } }

export type ChatMessage =
    | { role: "system" | "user", content: string }
    | { role: "assistant", content: string, tool_calls?: ToolCall[], thinking?: string }
    | { role: "tool", tool_name: string, content: string }

export type ChatRequest = {
    model: string
    messages: ChatMessage[]
    tools?: { type: "function", function: { name: string, description: string, parameters: unknown } }[]
    format?: unknown // a JSON Schema that the answer must follow
    think?: boolean
    options?: Record<string, unknown>
}

export type Assistant = Extract<ChatMessage, { role: "assistant" }>

/** Where the time of one answer went, in milliseconds, as Ollama measured it. */
export type ChatTiming = {
    load: number                                  // loading the model, when it was not in memory
    read: number, tokensRead: number              // the prompt. Ollama skips what it still has from the call before
    write: number, tokensWritten: number
}

export type ChatAnswer = { message: Assistant, timing?: ChatTiming }

/** One answer of the model. */
export type Chat = (request: ChatRequest) => Promise<ChatAnswer>

export const ollamaChat: Chat = async request => {
    let response: Response
    try {
        response = await fetch(`${OLLAMA_URL}/api/chat`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...request, stream: false }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        })
    } catch (error) {
        const reason = error instanceof Error && error.name === "TimeoutError"
            ? `no answer from Ollama within ${TIMEOUT_MS / 1000} seconds: set OLLAMA_TIMEOUT_MS higher, or use a smaller model`
            : `no answer from Ollama at ${OLLAMA_URL}: is it running?`
        throw new Error(reason, { cause: error })
    }
    if (!response.ok) {
        throw new Error(`Ollama failed with model "${request.model}" (${response.status}): ${await response.text()}`)
    }
    const { message, ...raw } = await response.json() as { message: Assistant } & Record<string, unknown>
    const numberOf = (key: string) => typeof raw[key] === "number" ? raw[key] : 0
    const millisecondsOf = (key: string) => numberOf(key) / 1e6 // it counts in nanoseconds
    return {
        message,
        timing: {
            load: millisecondsOf("load_duration"),
            read: millisecondsOf("prompt_eval_duration"), tokensRead: numberOf("prompt_eval_count"),
            write: millisecondsOf("eval_duration"), tokensWritten: numberOf("eval_count"),
        },
    }
}
