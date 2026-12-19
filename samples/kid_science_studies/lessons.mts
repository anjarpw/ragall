/** Reads the lessons in source/. Importing this file does nothing by itself, unlike migrate.mts. */
import { join, relative, sep } from "node:path"
import type { ExternalSourceRepo } from "../../nodejs/src/contracts/repository.js"
import { anchorIdOf } from "../../nodejs/src/ingestion/seeding/anchorStoreManager.js"
import { FileExternalSourceRepo } from "../../nodejs/src/libraries/externalSource/fileExternalSourceRepo.js"
import type { Metadata } from "../../nodejs/src/models/anchor.js"
import { recursiveFileExplorer } from "../../nodejs/src/source/fileExplorer.js"

const LESSONS_FOLDER = "source"
const LESSONS_DIR = join(import.meta.dirname, LESSONS_FOLDER)

export const SOURCE_TYPE = "kid_science_studies"

export type Lesson = {
    anchorId: string
    sourceKey: string // the file below source/, e.g. "animal-birds.md"
    text: string      // without the front matter and the connected ideas
    metadata: Metadata
    connections: { toFile: string, description: string }[]
}

/** "[birds, eggs]" gives both, anything else is one value. */
function valuesOf(value: string): string[] {
    const list = /^\[(.*)\]$/.exec(value)
    return list ? list[1]!.split(",").map(item => item.trim()).filter(item => item !== "") : [value]
}

function parseLesson(sourceKey: string, content: string): Lesson {
    const parts = /^---\n(.*?)\n---\n(.*?)\n## Connected ideas\n(.*)$/s.exec(content.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n"))
    if (!parts) {
        throw new Error(`${sourceKey}: expected front matter, the lesson, then "## Connected ideas"`)
    }
    const [, frontMatter, text, ideas] = parts as unknown as [string, string, string, string]

    const metadata = Object.fromEntries(frontMatter.split("\n").map(line => {
        const colon = line.indexOf(":") // the first one: a title may have its own
        if (colon < 1) {
            throw new Error(`${sourceKey}: cannot read the front matter line "${line}"`)
        }
        return [line.slice(0, colon), valuesOf(line.slice(colon + 1).trim())]
    }))
    delete metadata.links // the connected ideas say the same, with a description

    const connections = ideas.split("\n").filter(line => line.trim() !== "").map(line => {
        const idea = /^- \[.+\]\((.+)\): (.+)$/.exec(line)
        if (!idea) {
            throw new Error(`${sourceKey}: cannot read the connected idea "${line}"`)
        }
        return { toFile: idea[1]!, description: idea[2]! }
    })

    const anchorId = anchorIdOf({ sourceTypeKey: SOURCE_TYPE, sourceKey })
    return { anchorId, sourceKey, text: text.trim(), metadata, connections }
}

/** Every lesson, by its sourceKey. */
export async function readLessons(): Promise<Map<string, Lesson>> {
    const files = recursiveFileExplorer(LESSONS_DIR, /\.md$/i, ({ filePath }) => ({
        sourceTypeKey: SOURCE_TYPE,
        sourceKey: relative(LESSONS_DIR, filePath).split(sep).join("/"),
    }))

    const lessons = new Map<string, Lesson>()
    for await (const file of files) {
        const { sourceKey } = file.getKey()
        if (sourceKey !== "README.md") { // the table of contents
            lessons.set(sourceKey, parseLesson(sourceKey, file.getSource()))
        }
    }
    if (lessons.size === 0) {
        throw new Error(`no lessons in ${LESSONS_DIR}`)
    }
    return lessons
}

/** The texts of the lessons, read from source/ itself. It never writes, so there is no second copy. */
export class LessonSourceRepo implements ExternalSourceRepo {
    private readonly files = new FileExternalSourceRepo(import.meta.dirname)

    /** The text as it was indexed: without the front matter and the connected ideas. */
    async get(sourceTypeKey: string, sourceKey: string): Promise<string | undefined> {
        if (sourceTypeKey !== SOURCE_TYPE) {
            return undefined
        }
        const content = await this.files.get(LESSONS_FOLDER, sourceKey)
        return content === undefined ? undefined : parseLesson(sourceKey, content).text
    }

    async list(sourceTypeKey: string, sourceKeys: string[]): Promise<Record<string, string>> {
        const found = await Promise.all(sourceKeys.map(async key => [key, await this.get(sourceTypeKey, key)] as const))
        return Object.fromEntries(found.filter((entry): entry is readonly [string, string] => entry[1] !== undefined))
    }

    /** Writes nothing: only checks that source/ has this text. false means it does not. */
    async set(sourceTypeKey: string, sourceKey: string, source: string): Promise<boolean> {
        return await this.get(sourceTypeKey, sourceKey) === source
    }
}
