/** Merges ranked lists of anchor ids into one. */
export interface Merger {
    /** sorts: key is pipeKey, value is anchor ids, best first. Returns ids from those lists, best first. */
    merge(sorts: Record<string, string[]>): Promise<string[]>
}
