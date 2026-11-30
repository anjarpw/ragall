import { seed } from "./seedMarkdownFolder.js"

async function run() {
    const [folder, sourceStoreDir = ".ragall-sources"] = process.argv.slice(2)
    if (!folder) {
        console.error("usage: npm run sample:seed -- <folder> [sourceStoreDir]")
        process.exitCode = 1
    } else {
        await seed(folder, sourceStoreDir)
    }
}
run()