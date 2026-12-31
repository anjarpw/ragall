/** How good a ranking is. Pure functions: importing this file does nothing by itself. */

const RRF_K = 60 // the usual constant: how much less a lower place counts

/**
 * One ranking from all the searches of an agent, by reciprocal rank fusion: what it found first and found often is first.
 * With only its last search, an agent that looks up the parts of a question one by one would lose all but the last part.
 */
export function fuse(searches: string[][]): string[] {
    const scores = new Map<string, number>()
    for (const found of searches) {
        for (const [i, id] of [...new Set(found)].entries()) {
            scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + i + 1))
        }
    }
    // the sort is stable: equal scores keep the order in which they were found
    return [...scores].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

/** 1 / the place of the first expected item, or 0 when it is not in the first k. Its average over questions is the MRR. */
export function reciprocalRank(found: string[], expected: string[], k: number): number {
    const place = found.slice(0, k).findIndex(id => expected.includes(id))
    return place < 0 ? 0 : 1 / (place + 1)
}

/** The share of the expected items that are in the first k. */
export function recall(found: string[], expected: string[], k: number): number {
    const first = found.slice(0, k)
    return expected.filter(id => first.includes(id)).length / expected.length
}

export function average(values: number[]): number {
    return values.length === 0 ? NaN : values.reduce((sum, value) => sum + value, 0) / values.length
}
