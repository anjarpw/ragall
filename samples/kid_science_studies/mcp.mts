/**
 * An MCP server over stdio that searches the lessons: the client starts it, one for itself. From nodejs/:
 *
 *     npm run --silent sample:kids:mcp
 *
 * To run one server for any number of clients instead, see serve.mts. With --fixed-search it also offers
 * "search_lessons": see server.mts. stdout carries the protocol, so log to stderr only (and keep npm's --silent).
 */
import { serveStdio } from "../../nodejs/src/libraries/mcp/packages.js"
import { LessonStore } from "./retrieval.mjs"
import { lessonServerOver } from "./server.mjs"

const store = new LessonStore()
const handle = serveStdio(await lessonServerOver(store, { withFixedSearch: process.argv.includes("--fixed-search") }))

// the client closing stdin means it is done with us
process.stdin.once("end", async () => {
    await handle.close()
    store.close()
})
