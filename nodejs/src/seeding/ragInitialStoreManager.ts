import type { AnchorStoreManager } from "./anchorStoreManager.js"
import type { IndexStoreManager } from "./indexStoreManagers.js"
import type { SourceOf } from "../ingestion/source.js"
import type { SourceKey } from "../models/source.js"

export type StoreFailure = {
    key: SourceKey
    stage: string // "anchor", or the name of an indexer
    error: unknown
}

export type StoreReport = {
    stored: string[] // anchorIds that went through every indexer
    failed: StoreFailure[]
}

/** Stores the base anchor, then every index under its anchorId. Does not handle trees or graphs. */
export class RagInitialStoreManager<T> {
    constructor(
        private readonly anchorStoreManager: AnchorStoreManager<T>,
        private readonly indexers: IndexStoreManager[],
    ) { }

    /** One item at a time. A failed item is reported and the rest still go on. */
    async storeAll(items: AsyncIterable<SourceOf<T>> | Iterable<SourceOf<T>>): Promise<StoreReport> {
        const report: StoreReport = { stored: [], failed: [] }
        for await (const item of items) {
            await this.storeOne(item, report)
        }
        return report
    }

    private async storeOne(item: SourceOf<T>, report: StoreReport): Promise<void> {
        const key = item.getKey()
        let stored
        try {
            stored = await this.anchorStoreManager.store(item)
        } catch (error) {
            report.failed.push({ key, stage: "anchor", error })
            return // without an anchor there is nothing to index
        }

        const { anchor, indexSource } = stored
        // async, so that an indexer that throws at once is caught like any other
        const results = await Promise.allSettled(this.indexers.map(
            async indexer => indexer.index(anchor.anchorId, indexSource, anchor)))
        let ok = true
        results.forEach((result, i) => {
            if (result.status === "rejected") {
                ok = false
                report.failed.push({ key, stage: this.indexers[i]!.name, error: result.reason })
            }
        })
        if (ok) {
            report.stored.push(anchor.anchorId)
        }
    }
}
