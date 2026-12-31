/** How good a ranking is. Pure functions: importing this file does nothing by itself. */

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
