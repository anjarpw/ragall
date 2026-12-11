import { mkdir, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, relative, resolve, sep } from "node:path"
import type { RawChunkData } from "./chunker.js"

/**
 * Writes each chunk to outDir under the name given by nameOf, and returns the paths written.
 * Existing files are overwritten: making names unique across runs is up to nameOf.
 */
export async function fileSaver(
    outDir: string,
    chunks: AsyncIterable<RawChunkData>,
    nameOf: (data: RawChunkData) => string,
): Promise<string[]> {
    const root = resolve(outDir)
    const written = new Set<string>()

    for await (const data of chunks) {
        const name = nameOf(data)
        const path = resolve(root, name)
        const below = relative(root, path)
        if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) {
            throw new Error(`chunk file name "${name}" is not inside "${outDir}"`)
        }
        if (written.has(path)) {
            throw new Error(`chunk file name "${name}" was given to two chunks`)
        }

        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, data.source, "utf8")
        written.add(path)
    }

    return [...written]
}
