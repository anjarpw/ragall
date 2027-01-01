/** Writes a run of the agent as Markdown. Importing this file does nothing by itself. */
import type { StepTrace } from "../../nodejs/src/libraries/pipe/index.js"
import type { AgentRun, AgentStep, ModelTurn, Timed } from "./agent.mjs"

/** The run: where the time went, each thing in the order it happened, what was searched and found, and the answer. */
export function transcript(run: AgentRun): string {
    const started = [...run.turns, ...run.steps].map(({ startedAt }) => startedAt).sort()[0]
    return [
        `# ${run.question}`,
        `Agent: ${run.kind}. Model: ${run.model}. ${run.seconds.toFixed(1)} seconds${started ? `, started ${localTime(started, true)}` : ""}. Written by the program, not edited.`,
        "## Where the time went",
        summary(run),
        "## Step by step",
        timeline(run),
        "Steps inside a `merge`: break the query into several angles of subqueries, it may include BM25, metadata, vector searches of various questions.",
        "If necessary, you can enhance with graph:transverse after merging and takes beyond certain thresholds",
        "## What it searched",
        ...(run.steps.length > 0 ? run.steps.map(shown) : ["It called no tool."]),
        "## What it read before it answered",
        ...contextOf(run),
        "## Its answer",
        run.answer || (run.searchOnly ? "It was not asked for one." : "None: it used all of its turns."),
    ].join("\n\n") + "\n"
}

/** e.g. "12 ms" or "3.4 s". */
export function duration(milliseconds: number): string {
    return milliseconds < 999.5 ? `${Math.round(milliseconds)} ms` : `${(milliseconds / 1000).toFixed(1)} s`
}

function summary({ turns, steps, seconds }: AgentRun): string {
    const total = seconds * 1000
    const sum = (parts: number[]) => parts.reduce((all, part) => all + part, 0)
    const model = sum(turns.map(({ milliseconds }) => milliseconds))
    const retrieval = sum(steps.map(({ milliseconds }) => milliseconds))
    const timings = turns.flatMap(({ timing }) => timing ? [timing] : [])
    const row = (name: string, milliseconds: number) =>
        `| ${name} | ${duration(milliseconds)} | ${total > 0 ? Math.round(milliseconds / total * 100) : 0}% |`

    // the reranker is the slowest part of a search, so it is told apart
    const reranking = sum(steps.flatMap(({ trace = [] }) => flat(trace)).filter(({ identifier }) => identifier === "rerank").map(({ milliseconds }) => milliseconds))
    return [
        "| | Time | Share |",
        "| --- | --- | --- |",
        row(`The model, ${count(turns.length, "turn")}`, model),
        ...(timings.length > 0 ? [
            row("- loading it", sum(timings.map(({ load }) => load))),
            row("- reading", sum(timings.map(({ read }) => read))),
            row("- writing", sum(timings.map(({ write }) => write))),
        ] : []),
        row(`Retrieval, ${count(steps.length, "call")}`, retrieval),
        ...(reranking > 0 ? [row("- of which reranking", reranking)] : []),
        row("Everything else", Math.max(0, total - model - retrieval)),
    ].join("\n")
}

function timeline({ turns, steps }: AgentRun): string {
    type Event = Timed & { what: string, result: string, trace?: StepTrace[] }
    const events: Event[] = []
    // a turn, then the calls that it made
    let next = 0
    for (const turn of turns) {
        events.push({ ...turn, what: "**Model**", result: told(turn) })
        for (const { startedAt, milliseconds, tool, error, files, note, withoutText, trace } of steps.slice(next, next + turn.calls.length)) {
            const result = error !== undefined ? "error" : files ? `${files.length} found${withoutText ? ", **without their text**" : note === undefined ? "" : trace?.some(({ identifier }) => identifier === "rerank") ? ", **reranked by the server**" : ", text added by the server"}` : "read"
            events.push({ startedAt, milliseconds, what: `**\`${tool}\`**`, result, ...(trace ? { trace } : {}) })
        }
        next += turn.calls.length
    }

    const rows = events.flatMap(({ startedAt, milliseconds, what, result, trace = [] }, i) => [
        [String(i + 1), localTime(startedAt), duration(milliseconds), what, result],
        ...traceRows(trace, String(i + 1), Date.parse(startedAt)),
    ])
    return [
        "| # | Started | Took | What | Result |",
        "| --- | --- | --- | --- | --- |",
        ...rows.map(cells => `| ${cells.join(" | ")} |`),
    ].join("\n")
}

function told({ timing, calls }: ModelTurn): string {
    const does = calls.length > 0 ? `calls ${calls.map(name => `\`${name}\``).join(", ")}` : "answers"
    if (!timing) {
        return does
    }
    const { load, read, tokensRead, write, tokensWritten } = timing
    return `${does}: ${load >= 100 ? `loads in ${duration(load)}, ` : ""}reads ${tokensRead} tokens in ${duration(read)}, writes ${tokensWritten} in ${duration(write)}`
}

/** The steps of a pipe, numbered below the call: 2.1, 2.1.1. */
function traceRows(trace: StepTrace[], number: string, callStarted: number): string[][] {
    return trace.flatMap(({ identifier, startedAfter, milliseconds, found, pipe, steps = [] }, i) => {
        const own = `${number}.${i + 1}`
        return [
            [own, localTime(new Date(callStarted + startedAfter).toISOString()), duration(milliseconds),
                `${pipe === undefined ? "" : `${pipe.replaceAll("|", "\\|")}: `}\`${identifier}\``, `${found} found`],
            ...traceRows(steps, own, callStarted),
        ]
    })
}

function flat(trace: StepTrace[]): StepTrace[] {
    return trace.flatMap(step => [step, ...flat(step.steps ?? [])])
}

function shown({ tool, args, error, files, note }: AgentStep, i: number): string {
    return [
        `### Call ${i + 1}: \`${tool}\``,
        `\`\`\`json\n${JSON.stringify(args, null, 2)}\n\`\`\``,
        error !== undefined ? `Error: ${error}`
            : files === undefined ? "Read by the agent."
            : files.length === 0 ? "No lessons."
            : files.map((file, rank) => `${rank + 1}. ${file}`).join("\n"),
        ...(note ? [`The server told the agent: ${note}`] : []),
    ].join("\n\n")
}

/** The text of each lesson that the model was given, once, in the order in which it got them. */
function contextOf({ steps }: AgentRun): string[] {
    const seen = new Set<string>()
    const lessons = steps.flatMap(({ context = [] }, i) => context.map(lesson => ({ ...lesson, call: i + 1 })))
        .filter(({ file }) => !seen.has(file) && seen.add(file))
    if (lessons.length === 0) {
        return ["No text of any lesson: what it answers does not come from them."]
    }
    return lessons.map(({ file, rank, text, cut, call }, i) => [
        `### ${i + 1}. ${file}`,
        `From call ${call}${rank === undefined ? ", not reranked" : `, rank ${rank.toFixed(2)}`}.`
            + (cut ? " **The result was too long: the model saw only the beginning of this text, or nothing.**" : ""),
        // quoted, so that the headings of a lesson are not taken for those of this file
        text.trim().split(/\r?\n/).map(line => `> ${line}`.trimEnd()).join("\n"),
    ].join("\n\n"))
}

/** The beginning of each text on a line of its own, to follow a run while the model is still writing. */
export function preview({ context = [] }: AgentStep): string {
    return context.map(({ file, text }) => {
        const plain = text.replace(/^#.*$/gm, "").replaceAll("**", "").replace(/\s+/g, " ").trim()
        return `    ${file}: ${plain.length > 110 ? `${plain.slice(0, 110)}...` : plain}`
    }).join("\n")
}

/** On the clock of this computer, e.g. "17:42:03.512". */
function localTime(iso: string, withDate = false): string {
    const date = new Date(iso)
    const two = (value: number) => String(value).padStart(2, "0")
    const time = `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`
    return withDate
        ? `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${time}`
        : `${time}.${String(date.getMilliseconds()).padStart(3, "0")}`
}

function count(n: number, name: string): string {
    return `${n} ${name}${n === 1 ? "" : "s"}`
}
