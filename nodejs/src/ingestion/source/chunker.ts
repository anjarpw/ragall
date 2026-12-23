import { createReadStream } from "node:fs"

export type RawChunkData = {
    index: number  // from 0, in document order
    source: string // the text of the chunk
    page?: number  // for paged formats; not set for text files
}

const HEADING = /^#{1,6}\s/
const FENCE = /^\s*(```|~~~)/

/**
 * Splits a Markdown or text file into chunks of at most chunkSize characters, reading it as a stream.
 * It cuts at headings first, then between paragraphs, and inside a paragraph only if it is too long.
 */
export async function* chunker(filePath: string, chunkSize: number): AsyncGenerator<RawChunkData> {
    if (!Number.isInteger(chunkSize) || chunkSize < 2) {
        throw new Error(`chunkSize must be an integer of at least 2, got ${chunkSize}`)
    }

    let chunk = ""     // finished paragraphs waiting to be yielded
    let hasBody = false // false while the chunk holds only headings
    let paragraph = ""
    let inFence = false
    let index = 0
    const ready: RawChunkData[] = []

    const emit = (text: string) => {
        const source = text.replace(/^\n+|\s+$/g, "")
        if (source) ready.push({ index: index++, source })
    }
    const flushChunk = () => {
        emit(chunk)
        chunk = ""
        hasBody = false
    }
    // emits the front of an over-long paragraph, so memory stays bounded
    const splitLong = () => {
        while (paragraph.length > chunkSize) {
            flushChunk()
            const space = Math.max(paragraph.lastIndexOf(" ", chunkSize), paragraph.lastIndexOf("\n", chunkSize))
            let cut = space > 0 ? space : chunkSize
            const last = paragraph.charCodeAt(cut - 1)
            if (last >= 0xd800 && last <= 0xdbff) cut-- // keep both halves of a surrogate pair together
            emit(paragraph.slice(0, cut))
            paragraph = paragraph.slice(cut).replace(/^\s+/, "")
        }
    }
    const endParagraph = () => {
        splitLong()
        if (!paragraph.trim()) {
            paragraph = ""
            return
        }
        if (chunk && chunk.length + paragraph.length + 1 > chunkSize) flushChunk()
        chunk = chunk ? `${chunk}\n${paragraph}` : paragraph
        if (!HEADING.test(paragraph)) hasBody = true
        paragraph = ""
    }
    const addLine = (line: string) => {
        if (!inFence && HEADING.test(line)) {
            endParagraph()
            if (hasBody) flushChunk() // consecutive headings stay with the text below them
            paragraph = line
            endParagraph()
            return
        }
        if (!inFence && !paragraph && !line.trim()) {
            if (chunk && chunk.length < chunkSize) chunk += "\n" // keep the blank line
            return
        }
        if (FENCE.test(line)) inFence = !inFence
        paragraph = paragraph ? `${paragraph}\n${line}` : line
        if (line.trim() === "" && !inFence) endParagraph()
        else splitLong()
    }

    let rest = ""
    let continuing = false // the front of the current line is already in the paragraph
    let first = true
    const finishLine = (line: string) => {
        if (continuing) {
            paragraph += line
            continuing = false
            splitLong()
        } else {
            addLine(line)
        }
    }

    for await (const piece of createReadStream(filePath, { encoding: "utf8" })) {
        rest += first ? (piece as string).replace(/^\uFEFF/, "") : (piece as string)
        first = false
        const lines = rest.split("\n")
        rest = lines.pop()!
        for (const line of lines) {
            finishLine(line.replace(/\r$/, ""))
            yield* ready.splice(0)
        }
        // a very long line with no line break must not pile up in memory
        if (rest.length > chunkSize * 4) {
            paragraph += paragraph && !continuing ? `\n${rest}` : rest
            continuing = true
            rest = ""
            splitLong()
            yield* ready.splice(0)
        }
    }
    if (rest || continuing) finishLine(rest.replace(/\r$/, ""))
    endParagraph()
    flushChunk()
    yield* ready.splice(0)
}
