/** Writes RESULTS.md from the raw results. Importing this file does nothing by itself. */
import { isSearch, NOT_FOUND } from "../agent.mjs"
import type { Cutoffs } from "./cutoff.mjs"
import { average, fuse, recall, reciprocalRank } from "./metrics.mjs"
import { QUESTIONS, type Question, type QuestionType } from "./questions.mjs"
import type { AgentResult } from "./run.mjs"

export type SearchName = "vector" | "bm25" | "hybrid" | "hybrid + rerank"
export type SearchResult = { search: SearchName, id: string, found: string[], milliseconds: number }
type AgentResults = { model: string, results: AgentResult[] }

export type Raw = {
    searches: SearchResult[] | undefined
    cutoff: Cutoffs | undefined
    fixed: AgentResults | undefined
    composed: AgentResults | undefined
}

type Ranked = { id: string, found: string[] }

const TYPES: QuestionType[] = ["simple", "paraphrase", "several", "limited"]
const NOT_RUN = "not run yet"

const questionOf = new Map(QUESTIONS.map(question => [question.id, question]))
const percent = (share: number) => Number.isNaN(share) ? "-" : `${Math.round(share * 100)}%`
const score = (value: number) => Number.isNaN(value) ? "-" : value.toFixed(2)

export function report({ searches, cutoff, fixed, composed }: Raw): string {
    const names: SearchName[] = ["vector", "bm25", "hybrid", "hybrid + rerank"]
    const setups: { name: string, ranked: Ranked[] | undefined }[] = [
        ...names.map(name => ({ name: `Fixed: ${name}`, ranked: searches?.filter(({ search }) => search === name) })),
        { name: "Agent, fixed hybrid tool", ranked: rankedBy(fixed) },
        { name: "Agent, composes the pipe", ranked: rankedBy(composed) },
    ]
    const count = (type: QuestionType) => QUESTIONS.filter(question => question.type === type).length

    return `# Benchmark results

Written by \`run.mts\`: do not edit. What each setup is, and how to run it, is in [README.md](README.md).

${QUESTIONS.length} questions over 129 lessons: ${[...TYPES, "no answer" as const].map(type => `${count(type)} ${type}`).join(", ")}.

## Finding the lessons

MRR@10: 1 when an expected lesson is always first, 0.5 when it is always second. Recall@5: the share of the expected
lessons that are in the first 5. "No answer" questions are not in this table.

${table(
        ["Setup", "MRR@10", "Recall@5", ...TYPES.map(type => `MRR ${type}`), ...TYPES.map(type => `Recall ${type}`)],
        setups.map(({ name, ranked }) => [name, ...(ranked ? quality(ranked) : [NOT_RUN])]),
    )}

## The agent

${table(
        ["Agent", "Model", "Runs", "Searched at all", "First search valid", "First search loads its text itself", "Searches per question", "Refuses a question without an answer", "Refuses a question that has one", "Seconds per question", "of which the model", "of which retrieval"],
        [["Fixed hybrid tool", ...behaviour(fixed)], ["Composes the pipe", ...behaviour(composed)]],
    )}

## The cutoff of the reranker

${cutoff ? cutoffText(cutoff) : NOT_RUN}

## Time without an LLM

Milliseconds per search, median, with the models loaded.

${searches ? table(["Search", "Median"], names.map(name => [name, median(searches.filter(({ search }) => search === name).map(({ milliseconds }) => milliseconds)).toFixed(0)])) : NOT_RUN}
`
}

function rankedBy(agent: AgentResults | undefined): Ranked[] | undefined {
    return agent?.results.map(({ id, run }) => ({
        id,
        found: fuse(run.steps.filter(isSearch).map(({ files = [] }) => files.map(file => file.replace(/\.md$/, "")))),
    }))
}

function quality(ranked: Ranked[]): string[] {
    const answerable = ranked.flatMap(({ id, found }) => {
        const question = questionOf.get(id)
        return question && question.type !== "no answer" ? [{ question, found }] : []
    })
    const over = (rows: { question: Question, found: string[] }[], measure: typeof recall, k: number) =>
        score(average(rows.map(({ question, found }) => measure(found, question.expected, k))))
    const ofType = (type: QuestionType) => answerable.filter(({ question }) => question.type === type)
    return [
        over(answerable, reciprocalRank, 10), over(answerable, recall, 5),
        ...TYPES.map(type => over(ofType(type), reciprocalRank, 10)),
        ...TYPES.map(type => over(ofType(type), recall, 5)),
    ]
}

function behaviour(agent: AgentResults | undefined): string[] {
    if (!agent) {
        return [NOT_RUN]
    }
    const runs = agent.results.map(({ id, run }) => ({ run, hasAnswer: questionOf.get(id)?.type !== "no answer", searches: run.steps.filter(isSearch) }))
    const saysNo = (hasAnswer: boolean) => percent(average(runs.filter(row => row.hasAnswer === hasAnswer)
        .map(({ run, searches }) => Number(run.searchOnly && searches.length > 0
            ? searches.at(-1)?.files?.length === 0 // it would have nothing to answer from
            : run.answer.toUpperCase().includes(NOT_FOUND)))))
    return [
        agent.model,
        String(runs.length),
        percent(average(runs.map(({ searches }) => Number(searches.length > 0)))),
        // an agent that never searches has not written a valid pipe
        percent(average(runs.map(({ searches }) => Number(searches.length > 0 && searches[0]!.error === undefined)))),
        // the server adds a text that the pipe forgot, with a note: that is not to the agent's credit
        percent(average(runs.map(({ searches }) => Number(searches.length > 0 && searches[0]!.error === undefined && searches[0]!.note === undefined)))),
        score(average(runs.map(({ searches }) => searches.length))),
        saysNo(false),
        saysNo(true),
        average(runs.map(({ run }) => run.seconds)).toFixed(0),
        secondsOf(runs.map(({ run }) => run.turns)),
        secondsOf(runs.map(({ run }) => run.steps)),
    ]
}

function secondsOf(perRun: { milliseconds: number }[][]): string {
    return average(perRun.map(parts => parts.reduce((sum, { milliseconds }) => sum + milliseconds, 0) / 1000)).toFixed(1)
}

function cutoffText({ chosen, chosenOn, checkedOn, all }: Cutoffs): string {
    const cells = ({ expectedKept, othersKept, emptied }: Cutoffs["chosenOn"]) => [percent(expectedKept), othersKept.toFixed(1), percent(emptied)]
    const head = ["Expected lessons kept", "Other lessons kept, per question", "\"No answer\" questions left empty"]
    return `What stays of the 20 lessons that the reranker is given for each question, when those with a lower raw score are
dropped. The model calls a score of 0 "as likely relevant as not": on these lessons that is far too strict.


${table(["Lowest score", ...head], all.map(row => [String(row.minScore), ...cells(row)]))}

The highest one that keeps at least 95% of the expected lessons was chosen on half of the questions: **${chosen}**.
It is \`NEUTRAL_SCORE\` in \`retrieval.mts\`, so there a \`minRank\` of 0 cuts at this score.

${table(["Questions", ...head], [["It was chosen on", ...cells(chosenOn)], ["It was checked on", ...cells(checkedOn)]])}`
}

function median(values: number[]): number {
    const sorted = [...values].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)] ?? NaN
}

function table(head: string[], rows: string[][]): string {
    const line = (cells: string[]) => `| ${head.map((_, i) => cells[i] ?? "").join(" | ")} |`
    return [line(head), line(head.map(() => "---")), ...rows.map(line)].join("\n")
}
