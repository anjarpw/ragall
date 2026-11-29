import type { AnyRetrievedAnchor } from "./models/anchor.js"

/** One step of a Pipe. */
export interface PipeFunc {
    identifier: string               // e.g. "rerank"
    paramNames: string[]             // order in which params are described
    params: Record<string, unknown>  // e.g. { limit: 3 }
    /** Takes the previous step's anchor ids and returns its results, sorted, best first. */
    runPipe: RunPipe
}

export type RunPipe = (previousAnchorIds: string[]) => Promise<AnyRetrievedAnchor[]>


export type PipeResult = {
    anchorIds: string[] // output of the last step, in its order
    chronologicalRetrievalMap: Record<string, AnyRetrievedAnchor[]> // key: anchorId, oldest first
}

export class Pipe {
    private readonly funcs: PipeFunc[]

    constructor(...funcs: PipeFunc[]) {
        this.funcs = funcs
    }

    /** Each run has its own history, so nothing is shared between runs. */
    async run(initialAnchorIds: string[] = []): Promise<PipeResult> {
        // no prototype, so an anchorId such as "constructor" is just a key
        const chronologicalRetrievalMap: Record<string, AnyRetrievedAnchor[]> = Object.create(null)
        let anchorIds = [...initialAnchorIds]

        for (const func of this.funcs) {
            const retrieved = await func.runPipe([...anchorIds])
            for (const anchor of retrieved) {
                (chronologicalRetrievalMap[anchor.anchorId] ??= []).push(anchor)
            }
            // a Set keeps first-seen order, so the ranking survives de-duplication
            anchorIds = [...new Set(retrieved.map(x => x.anchorId))]
        }

        return { anchorIds, chronologicalRetrievalMap }
    }

    /** One line per step, e.g. `2. rerank(limit=3)`. */
    describe(): string {
        return this.funcs.map((func, i) => {
            const args = func.paramNames
                .filter(name => func.params[name] !== undefined)
                .map(name => `${name}=${JSON.stringify(func.params[name])}`)
            return `${i + 1}. ${func.identifier}(${args.join(", ")})`
        }).join("\n")
    }
}
