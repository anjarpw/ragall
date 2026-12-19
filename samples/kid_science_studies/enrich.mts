/** Writes a short context for each lesson with a local Ollama model. Importing this file does nothing by itself. */
import { ContentEnricher, type LLM } from "../../nodejs/src/ingestion/seeding/contentEnricher.js"
import type { Lesson } from "./lessons.mjs"

const OLLAMA_URL = "http://127.0.0.1:11434"
const TIMEOUT_MS = 180_000 // the first call also loads the model

/** A model of the local Ollama server. */
export function ollama(model: string): LLM {
    return async prompt => {
        let response: Response
        try {
            response = await fetch(`${OLLAMA_URL}/api/chat`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    model,
                    messages: [
                        { role: "system", content: "Reply with the requested text only: no introduction, no title, no comments." },
                        { role: "user", content: prompt },
                    ],
                    stream: false,
                    think: false, // the context is short, so thinking would mostly cost time
                    options: { temperature: 0, num_ctx: 4096, num_predict: 300 }, // a longer answer is cut
                }),
                signal: AbortSignal.timeout(TIMEOUT_MS),
            })
        } catch (error) {
            throw new Error(`no answer from Ollama at ${OLLAMA_URL}: is it running?`, { cause: error })
        }
        if (!response.ok) {
            throw new Error(`Ollama failed with model "${model}" (${response.status}): ${await response.text()}`)
        }
        const { message } = await response.json() as { message: { content: string } }
        // small models may still begin with a line such as "Here is a short context:", which would be indexed
        const answer = message.content.trim().replace(/^[^\n]*:[ \t]*\n+/, "")
        if (answer === "") {
            throw new Error(`Ollama's model "${model}" gave an empty answer`)
        }
        return answer
    }
}

/** Asks the LLM once per lesson text, and not at all for a text whose context is already known. */
export class LessonEnricher extends ContentEnricher {
    private readonly contexts = new Map<string, string>() // key: the text of the lesson

    remember(text: string, context: string): void {
        this.contexts.set(text, context)
    }

    knows(text: string): boolean {
        return this.contexts.has(text)
    }

    override async enhance(text: string, externalContext?: string): Promise<string> {
        const known = this.contexts.get(text)
        if (known !== undefined) {
            return known
        }
        const context = await super.enhance(text, externalContext)
        this.remember(text, context)
        return context
    }
}

/** What the lesson's text does not say about itself. */
export function surroundingsOf({ metadata }: Lesson): string {
    return `Topic: ${metadata.topic?.join(", ")}\nTags: ${metadata.tags?.join(", ")}`
}
