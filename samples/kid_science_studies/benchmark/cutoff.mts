/**
 * Where to cut a reranked list. Pure functions: importing this file does nothing by itself.
 *
 * In raw scores of the cross-encoder. The one chosen becomes NEUTRAL_SCORE in retrieval.mts, so that it is rank 0.
 *
 * The cutoff is chosen on half of the questions and checked on the other half, so that it is not judged on the questions
 * it was fitted to.
 */
import { average } from "./metrics.mjs"
import type { Question } from "./questions.mjs"

/** One reranked lesson of one question. */
export type Scored = { id: string, lesson: string, score: number }

export type CutoffRow = {
    minScore: number
    expectedKept: number // the share of the expected lessons the reranker was given, that stay
    othersKept: number   // how many other lessons stay, per question
    emptied: number      // the share of the "no answer" questions that are left with nothing, as they should
}

export type Cutoffs = {
    chosen: number
    chosenOn: CutoffRow
    checkedOn: CutoffRow
    all: CutoffRow[] // over every question
}

/** The scores of this model go from about -11.5 to 11. */
const TRIED = [-12, -10, -9, -8, -7, -6, -5, -4, -2, 0, 2, 4]
const MUST_KEEP = 0.95 // of the expected lessons: losing an answer is worse than reading a wrong lesson

export function cutoffsFrom(scored: Scored[], questions: Question[]): Cutoffs {
    // every other question of each type
    const seen = new Map<string, number>()
    const [chosenFrom, checkedWith]: [Question[], Question[]] = [[], []]
    for (const question of questions) {
        const n = seen.get(question.type) ?? 0
        seen.set(question.type, n + 1)
        ;(n % 2 === 0 ? chosenFrom : checkedWith).push(question)
    }

    const rows = TRIED.map(minScore => rowAt(minScore, scored, chosenFrom))
    const chosenOn = rows.filter(row => row.expectedKept >= MUST_KEEP).at(-1) ?? rows[0]!
    return {
        chosen: chosenOn.minScore,
        chosenOn,
        checkedOn: rowAt(chosenOn.minScore, scored, checkedWith),
        all: TRIED.map(minScore => rowAt(minScore, scored, questions)),
    }
}

function rowAt(minScore: number, scored: Scored[], questions: Question[]): CutoffRow {
    const expected: boolean[] = []
    const others: number[] = []
    const emptied: boolean[] = []
    for (const question of questions) {
        const lessons = scored.filter(({ id }) => id === question.id)
        const kept = lessons.filter(({ score }) => score >= minScore)
        const isExpected = ({ lesson }: Scored) => question.expected.includes(lesson)
        if (question.type === "no answer") {
            emptied.push(kept.length === 0)
        } else {
            expected.push(...lessons.filter(isExpected).map(({ score }) => score >= minScore))
            others.push(kept.filter(lesson => !isExpected(lesson)).length)
        }
    }
    return { minScore, expectedKept: average(expected.map(Number)), othersKept: average(others), emptied: average(emptied.map(Number)) }
}
