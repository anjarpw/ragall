import type { SignedNorm } from "../../models/index.js"

/** A one-way connection to another anchor. */
export type Link = { toId: string, weight: SignedNorm }

/** The outgoing links of an id, in any order. */
export type LinksFrom = (id: string) => Promise<Link[]>

export type TransverseOptions = {
    top: number           // how many to find
    maxDepth: number      // 1 takes the direct neighbors only
    threshold: SignedNorm // a link is followed only if its own weight is above this, and above 0
}

export type Reached = {
    id: string
    effectiveWeight: SignedNorm // the weights of the links on the way, multiplied
    depth: number               // how many links that is
}

type Way = Reached & { visited: boolean }

/**
 * The top ids with the highest effective weight that startId leads to, highest first, without startId itself.
 *
 * Keeps a list of the best top so far. Again and again, it visits the heaviest one not visited yet: adds what that one
 * links to, reorders the list and cuts it to top. Once all of the list is visited, nothing better can be found, because
 * a longer way is never heavier than the way it continues.
 */
export async function transverse(startId: string, options: TransverseOptions, linksFrom: LinksFrom): Promise<Reached[]> {
    const { top, maxDepth, threshold } = options
    const minWeight = Math.max(threshold, 0) // two negative weights would multiply to a positive one

    const start: Way = { id: startId, effectiveWeight: 1, depth: 0, visited: false }
    let best = [start]
    for (let way: Way | undefined = start; way !== undefined; way = best.find(({ visited }) => !visited)) {
        way.visited = true
        const { id, effectiveWeight, depth } = way
        if (depth >= maxDepth) {
            continue
        }
        const next = (await linksFrom(id)).filter(link => link.weight > minWeight).map(link =>
            ({ id: link.toId, effectiveWeight: effectiveWeight * link.weight, depth: depth + 1, visited: false }))
        best = keepBest([...best, ...next], top + 1) // the start is always the first
    }

    const ids = new Set([startId])
    return best
        .filter(({ id }) => !ids.has(id) && ids.add(id)) // the first way to an id is its heaviest
        .map(({ id, effectiveWeight, depth }) => ({ id, effectiveWeight, depth }))
}

/**
 * The ways to the best ids, at most count of them, heaviest first. An id keeps a lighter way only if it is shorter:
 * from there it may get further before maxDepth.
 */
function keepBest(ways: Way[], count: number): Way[] {
    const shortest = new Map<string, number>()
    return ways.sort(byWeight).filter(({ id, depth }) => {
        const known = shortest.get(id)
        if (known === undefined ? shortest.size >= count : known <= depth) {
            return false
        }
        shortest.set(id, depth)
        return true
    })
}

/** Heaviest first, then the nearest, then by id, so that the order never depends on the database's. */
function byWeight(a: Reached, b: Reached): number {
    return b.effectiveWeight - a.effectiveWeight || a.depth - b.depth || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}
