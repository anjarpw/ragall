/**
 * The packages that a program outside nodejs/ needs to add its own tools and serve them. Such a program, e.g. one in
 * the samples/ of the repository, cannot import them by name: they are installed in nodejs/node_modules.
 */
export { serveStdio } from "@modelcontextprotocol/server/stdio"
export { z } from "zod"
