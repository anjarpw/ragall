/**
 * Asks the lessons a question and prints what the pipeline finds. From nodejs/:
 *
 *     npm run sample:kids:demo
 *     npm run sample:kids:demo -- "why is the sky blue?" --level "grades 4-6" --topic "Atmosphere" --top 5
 *
 * Without a question, it asks a few of its own.
 */
import { parseArgs } from "node:util"
import { LessonStore, type FoundLesson, type LessonSearch } from "./retrieval.mjs"

const EXAMPLES: LessonSearch[] = [
    { question: "why do birds fly away in winter?" },
    { question: "how does a vaccine protect me?" },
    { question: "what makes a volcano explode?", level: "grades 4-6" },
]

function print(lesson: FoundLesson, i: number): void {
    const firstParagraph = lesson.text.split("\n\n").find(paragraph => !paragraph.startsWith("#")) ?? ""
    console.log(`
${i + 1}. ${lesson.title} (rank ${lesson.rank.toFixed(2)}, ${lesson.level}, ${lesson.topic})
   file:    source/${lesson.file}
   context: ${lesson.context}
   lesson:  ${firstParagraph}`)
    for (const { title, effectiveWeight, depth, why } of lesson.connected) {
        console.log(`   leads to ${title} (weight ${effectiveWeight.toFixed(2)}, ${depth} away)${why ? `: ${why}` : ""}`)
    }
}

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { level: { type: "string" }, topic: { type: "string" }, top: { type: "string", default: "3" } },
})
const { level, topic } = values
const topK = Number(values.top)
const searches = positionals.length > 0
    ? [{ question: positionals.join(" "), level, topic }]
    : EXAMPLES.map(example => ({ ...example, level: level ?? example.level, topic: topic ?? example.topic }))

const store = new LessonStore()
try {
    for (const search of searches) {
        const filters = [search.level, search.topic].filter(filter => filter !== undefined).join(", ")
        console.log(`\n=== ${search.question}${filters && ` (only ${filters})`}`)

        const lessons = await store.find({ ...search, topK })
        if (lessons.length === 0) {
            const { level: levels, topic: topics } = await store.metadataAnchorRepo.getAvailableMetadata(["level", "topic"])
            console.log(`nothing found. The levels: ${levels?.join("; ")}. The topics: ${topics?.join("; ")}.`)
        }
        lessons.forEach(print)
    }
} finally {
    store.close()
}
