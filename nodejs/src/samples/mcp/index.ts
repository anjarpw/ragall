/**
 * An MCP server over stdio that searches what the seeding sample stored.
 *
 *     npm run --silent sample:mcp -- [sourceStoreDir]
 *
 * stdout carries the protocol, so log to stderr only (and keep npm's --silent).
 * The database: see ../openDatabase.ts.
 */
import { serveStdio } from "@modelcontextprotocol/server/stdio"
import { DEFAULT_EMBEDDER_DIMENSIONS } from "../../libraries/embedder/transformersEmbedder.js"
import { createMcpServer } from "../../libraries/mcp/mcpServer.js"
import { PostgresBM25AnchorRepo } from "../../repo/postgres/postgresBM25AnchorRepo.js"
import { PostgresMetadataAnchorRepo } from "../../repo/postgres/postgresMetadataAnchorRepo.js"
import { createSchema } from "../../repo/postgres/schema.js"
import { openDatabase } from "../openDatabase.js"
import { registerSteps } from "../registerSteps.js"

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
