/**
 * Measures how the SQLite searches slow down as a store grows, on made-up anchors. From nodejs/:
 *
 *     npm run sample:kids:bench:scale                  1,000, 10,000 and 50,000 anchors: a few minutes
 *     npm run sample:kids:bench:scale -- 1000 200000   other sizes
 *
 * It writes SCALE.md. The stores are temporary files, deleted at the end. No model is used: the vectors are random.
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { cpus, tmpdir } from "node:os"
import { join } from "node:path"
import type { DatabaseSync } from "node:sqlite"
import { BM25Retrieval } from "../../../nodejs/src/retrieval/index.js"
import {
    createSchema, openSqlite, SqliteBM25AnchorRepo, SqliteMetadataAnchorRepo, SqliteVectorAnchorRepo,
} from "../../../nodejs/src/repo/sqlite/index.js"

const DIMENSIONS = 384
const WORDS_PER_ANCHOR = 60    // different ones
const VOCABULARY = 20_000
const COMMON_SHARE = 0.5       // of the anchors have the word "common"
const RARE_EVERY = 1000        // one in this many has the word "rare"
const REPEATS = 7

const sizes = process.argv.slice(2).map(Number)
if (sizes.some(size => !Number.isInteger(size) || size < 1)) {
    throw new Error("the sizes must be positive integers")
}

/** Always the same numbers, so that two runs measure the same stores (mulberry32). */
function randomFrom(seed: number): () => number {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
    }
}

function randomVector(random: () => number): number[] {
    return Array.from({ length: DIMENSIONS }, () => random() - 0.5)
}

/** Straight into the tables: through the repositories it would take much longer, and only searching is measured. */
function fill(db: DatabaseSync, size: number, random: () => number): void {
    const anchor = db.prepare("INSERT INTO anchors (id, source_type_key, source_key, source_hash) VALUES (?, 'made-up', ?, '')")
    const vector = db.prepare("INSERT INTO vector_anchors (anchor_id, vector) VALUES (?, ?)")
    const keyword = db.prepare("INSERT INTO bm25_anchors (anchor_id, keyword, count) VALUES (?, ?, ?)")
    const metadata = db.prepare("INSERT INTO metadata_anchors (anchor_id, key, value) VALUES (?, 'group', ?)")
    db.exec("BEGIN")
    for (let i = 0; i < size; i++) {
        const id = `anchor-${i}`
        anchor.run(id, id)
        vector.run(id, new Uint8Array(Float32Array.from(randomVector(random)).buffer))
        const words = new Set(Array.from({ length: WORDS_PER_ANCHOR }, () => `word${Math.floor(random() * VOCABULARY)}`))
        if (random() < COMMON_SHARE) words.add("common")
        if (i % RARE_EVERY === 0) words.add("rare")
        for (const word of words) keyword.run(id, word, 1 + Math.floor(random() * 3))
        metadata.run(id, `group-${i % 100}`)
    }
    db.exec("COMMIT")
}

/** The median time in milliseconds. */
async function timeOf(search: () => Promise<unknown>): Promise<number> {
    await search() // the first one also reads the file into the cache
    const times: number[] = []
    for (let i = 0; i < REPEATS; i++) {
        const started = performance.now()
        await search()
        times.push(performance.now() - started)
    }
    return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!
}

/** The memory that the result of a search takes, in megabytes. */
async function memoryOf(search: () => Promise<unknown>): Promise<number> {
    if (!globalThis.gc) {
        throw new Error("run it with --expose-gc, as the npm script does")
    }
    globalThis.gc()
    const before = process.memoryUsage().heapUsed
    const held = [await search()] // used again below, or it would be collected before it is measured
    globalThis.gc()
    const megabytes = (process.memoryUsage().heapUsed - before) / 1e6
    held.length = 0
    return megabytes
}

const folder = await mkdtemp(join(tmpdir(), "ragall-scale-"))
const rows: string[] = []
try {
    for (const size of sizes.length > 0 ? sizes : [1_000, 10_000, 50_000]) {
        const db = openSqlite(join(folder, `${size}.db`))
        try {
            createSchema(db, { dimensions: DIMENSIONS })
            const random = randomFrom(size)
            fill(db, size, random)

            const query = randomVector(random)
            const vectors = new SqliteVectorAnchorRepo(db, { embed: async () => query })
            const keywords = new SqliteBM25AnchorRepo(db)
            const metadata = new SqliteMetadataAnchorRepo(db)
            const bm25 = new BM25Retrieval(keywords).getStepGenerator()
            const ranked = (keyword: string) => {
                const step = bm25.generatePipeStep({ keywords: [keyword], type: "OR", topK: 10, basedOnPrevious: false })
                return () => step.run([])
            }

            const cells = [
                await timeOf(() => vectors.list("", -1, 10, "COMPUTE")),
                await timeOf(ranked("rare")),
                await timeOf(ranked("common")),
                await timeOf(() => keywords.getAvailableBM25Keywords("word1")),
                await timeOf(() => metadata.listByKeyValues([{ key: "group", value: "group-1" }], "AND")),
            ].map(milliseconds => milliseconds < 10 ? milliseconds.toFixed(1) : milliseconds.toFixed(0))
            // what the bm25 step holds before it cuts to topK
            const megabytes = await memoryOf(() => keywords.listByKeywords(["common"], "OR"))
            rows.push(`| ${[size.toLocaleString("en-US"), ...cells, megabytes.toFixed(0)].join(" | ")} |`)
            console.log(rows.at(-1))
        } finally {
            db.close()
        }
    }
} finally {
    await rm(folder, { recursive: true, force: true })
}

const text = `# How the SQLite searches scale

Written by \`scale.mts\`: do not edit. Made-up anchors, each with a random vector of ${DIMENSIONS} numbers and about ${WORDS_PER_ANCHOR} different words.
Milliseconds, median of ${REPEATS}, each for the best 10. Measured on ${cpus()[0]?.model.trim() ?? "an unknown processor"}, Node ${process.version}.

| Anchors | \`vector\` | \`bm25\`, a word in 1 of ${RARE_EVERY} | \`bm25\`, a word in half of them | \`bm25_keywords\` | \`metadata\`, 1 in 100 | Memory of the common word, MB |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join("\n")}

What this shows, and what to do about it, is in [README.md](README.md#scaling-limits).
`
await writeFile(join(import.meta.dirname, "SCALE.md"), text)
console.log(`\n${text}`)
