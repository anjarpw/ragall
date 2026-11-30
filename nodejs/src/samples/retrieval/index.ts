import { retrieve } from "./retrieveFromSeed.js"

async function run() {
    const [query, sourceStoreDir = ".ragall-sources"] = process.argv.slice(2)
    if (!query) {
        console.error('usage: npm run sample:retrieve -- "<question>" [sourceStoreDir]')
        process.exitCode = 1
    } else {
        await retrieve(query, sourceStoreDir)
    }
}
run()
