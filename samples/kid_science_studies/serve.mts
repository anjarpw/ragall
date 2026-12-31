/**
 * The same MCP server as a process of its own, over HTTP, for any number of agents. From nodejs/:
 *
 *     npm run sample:kids:serve
 *
 * It listens on http://127.0.0.1:8787/mcp until you stop it with Ctrl+C. Environment variables:
 *   PORT               another port
 *   HOST               0.0.0.0 to let other computers connect. This needs MCP_TOKEN
 *   MCP_TOKEN          every request must then have the header "Authorization: Bearer <token>"
 *   MCP_ALLOWED_HOSTS  host names it is reached by besides localhost, separated by commas, e.g. that of a tunnel
 */
import { serveHttp } from "../../nodejs/src/libraries/mcp/index.js"
import { LessonStore } from "./retrieval.mjs"
import { lessonServerOver } from "./server.mjs"

const { PORT, HOST, MCP_TOKEN, MCP_ALLOWED_HOSTS } = process.env

const store = new LessonStore()
const running = await serveHttp(await lessonServerOver(store, { withFixedSearch: process.argv.includes("--fixed-search") }), {
    port: Number(PORT || 8787),
    ...(HOST ? { host: HOST } : {}),
    ...(MCP_TOKEN !== undefined ? { token: MCP_TOKEN } : {}),
    allowedHosts: (MCP_ALLOWED_HOSTS ?? "").split(",").map(name => name.trim()).filter(name => name !== ""),
})
console.log(`the lessons are served at ${running.url}${MCP_TOKEN ? ", with a token" : ""}. Stop with Ctrl+C`)

for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, async () => {
        await running.close()
        store.close()
    })
}
