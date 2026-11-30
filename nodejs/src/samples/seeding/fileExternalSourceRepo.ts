import { mkdir, readFile, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, relative, resolve, sep } from "node:path"
import type { ExternalSourceRepo } from "../../contracts/repository.js"

/**
 * The source texts as files: <rootDir>/<sourceTypeKey>/<sourceKey>.
 * For keys that are relative paths, such as "notes/a.md#0".
 */
export class FileExternalSourceRepo implements ExternalSourceRepo {
    constructor(private readonly rootDir: string) { }

    async get(sourceTypeKey: string, sourceKey: string): Promise<string | undefined> {
        try {
            return await readFile(this.pathOf(sourceTypeKey, sourceKey), "utf8")
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") {
                return undefined
            }
            throw error
        }
    }

    async list(sourceTypeKey: string, sourceKeys: string[]): Promise<Record<string, string>> {
        const found = await Promise.all(sourceKeys.map(
            async key => [key, await this.get(sourceTypeKey, key)] as const))
        return Object.fromEntries(found.filter((entry): entry is readonly [string, string] => entry[1] !== undefined))
    }

    async set(sourceTypeKey: string, sourceKey: string, source: string): Promise<boolean> {
        const path = this.pathOf(sourceTypeKey, sourceKey)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, source, "utf8")
        return true
    }

    private pathOf(sourceTypeKey: string, sourceKey: string): string {
        const root = resolve(this.rootDir)
        const path = resolve(root, sourceTypeKey, sourceKey)
        const below = relative(root, path)
        if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) {
            throw new Error(`source key "${sourceKey}" of type "${sourceTypeKey}" is not inside "${this.rootDir}"`)
        }
        return path
    }
}
