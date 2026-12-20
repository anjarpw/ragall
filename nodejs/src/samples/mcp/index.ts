/**
 * An MCP server over stdio that searches what the seeding sample stored.
 *
 *     npm run --silent sample:mcp -- [sourceStoreDir]
 *
 * stdout carries the protocol, so log to stderr only (and keep npm's --silent).
 * The database: see ../openDatabase.ts.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { DEFAULT_EMBEDDER_DIMENSIONS } from "../../libraries/embedder/index.js"
import { createMcpServer } from "../../libraries/mcp/index.js"
import { PostgresBM25AnchorRepo, PostgresMetadataAnchorRepo, createSchema } from "../../repo/postgres/index.js"
import { openDatabase, registerSteps } from "../index.js"

async function run() {
    const [sourceStoreDir = ".ragall-sources"] = process.argv.slice(2)
    const { db, close } = await openDatabase()
    await createSchema(db, { dimensions: DEFAULT_EMBEDDER_DIMENSIONS }) // safe at every start

    const stepCatalog = registerSteps(db, sourceStoreDir)
    const bm25AnchorRepo = new PostgresBM25AnchorRepo(db)
    const metadataAnchorRepo = new PostgresMetadataAnchorRepo(db)
    const handle = serveStdio(() => createMcpServer({ stepCatalog, bm25AnchorRepo, metadataAnchorRepo }))

    // the client closing stdin means it is done with us
    process.stdin.once("end", async () => {
        await handle.close()
        await close()
    })
}
run()
