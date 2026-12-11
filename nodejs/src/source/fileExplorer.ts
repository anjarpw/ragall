import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import type { SourceOf } from "../ingestion/source.js"
import type { SourceKey } from "../models/source.js"

export type FileData = {
    filePath: string // the root directory joined with the path below it
}

/**
 * Yields every file under rootDir whose name matches the pattern, in name order.
 * Each file is read just before it is yielded. Symbolic links are not followed.
 */
export async function* recursiveFileExplorer(
    rootDir: string,
    pattern: RegExp, // tested against the file name, e.g. /\.md$/
    toKey: (ref: FileData) => SourceKey,
): AsyncGenerator<SourceOf<FileData>> {
    const entries = await readdir(rootDir, { withFileTypes: true })
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))

    for (const entry of entries) {
        const filePath = join(rootDir, entry.name)
        if (entry.isDirectory()) {
            yield* recursiveFileExplorer(filePath, pattern, toKey)
            continue
        }

        pattern.lastIndex = 0 // a /g or /y pattern would otherwise remember the last match
        if (!entry.isFile() || !pattern.test(entry.name)) {
            continue
        }

        const ref: FileData = { filePath }
        const key = toKey(ref)
        const content = (await readFile(filePath, "utf8")).replace(/^﻿/, "")
        yield {
            getKey: () => key,
            getSource: () => content,
            getRef: () => ref,
        }
    }
}
