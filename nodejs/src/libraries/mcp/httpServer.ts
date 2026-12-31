import { createHash, timingSafeEqual } from "node:crypto"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { Readable } from "node:stream"
import type { ReadableStream } from "node:stream/web"
import {
    createMcpHandler, hostHeaderValidationResponse, localhostAllowedHostnames, originValidationResponse, type McpServer,
} from "@modelcontextprotocol/server"

const MCP_PATH = "/mcp"

export type HttpServerOptions = {
    port?: number     // 8787. 0 takes any free one
    host?: string     // 127.0.0.1: only this computer. Anything else needs a token
    token?: string    // when set, every request needs "Authorization: Bearer <token>"
    /** Host names that requests may be addressed to, besides localhost, e.g. that of a tunnel. Without the port. */
    allowedHosts?: string[]
}

export type RunningHttpServer = {
    url: string // where a client on this computer connects
    close(): Promise<void>
}

/**
 * Serves MCP over HTTP at /mcp, as a process of its own that any number of clients connect to.
 * With stdio, instead, each client starts a server for itself.
 * createMcp: called for each request, so create the repositories and the StepCatalog once, outside it.
 */
export async function serveHttp(createMcp: () => McpServer, options: HttpServerOptions = {}): Promise<RunningHttpServer> {
    const { port = 8787, host = "127.0.0.1", token, allowedHosts = [] } = options
    if (token === "") {
        throw new Error("the token is empty") // e.g. an unset variable: it must not turn the check off
    }
    if (!["127.0.0.1", "localhost", "::1"].includes(host) && token === undefined) {
        throw new Error(`listening on ${host} lets other computers search everything: set a token`)
    }

    const handler = createMcpHandler(createMcp, { onerror: error => console.error(error) })
    // a web page must not reach a server on this computer through the browser (DNS rebinding)
    const hostnames = [...localhostAllowedHostnames(), ...allowedHosts]

    const answer = async (request: Request): Promise<Response> => {
        const refused = hostHeaderValidationResponse(request, hostnames) ?? originValidationResponse(request, hostnames)
        if (refused) {
            return refused
        }
        if (new URL(request.url).pathname !== MCP_PATH) {
            return new Response(`not found: the MCP endpoint is ${MCP_PATH}\n`, { status: 404 })
        }
        if (token !== undefined && !sameText(request.headers.get("authorization") ?? "", `Bearer ${token}`)) {
            return new Response("a bearer token is needed\n", { status: 401, headers: { "www-authenticate": "Bearer" } })
        }
        return handler.fetch(request)
    }

    const server = createServer((incoming, outgoing) => {
        const gone = new AbortController()
        outgoing.once("close", () => gone.abort())
        toRequest(incoming, gone.signal)
            .then(answer)
            .then(response => send(response, outgoing))
            .catch(error => {
                console.error(error)
                if (!outgoing.headersSent) {
                    outgoing.writeHead(500)
                }
                outgoing.end()
            })
    })
    await listen(server, port, host)

    const { port: actualPort } = server.address() as AddressInfo
    return {
        url: `http://${host === "::1" ? "[::1]" : host === "0.0.0.0" ? "127.0.0.1" : host}:${actualPort}${MCP_PATH}`,
        close: async () => {
            await handler.close()
            await new Promise<void>(resolve => {
                server.close(() => resolve())
                server.closeAllConnections()
            })
        },
    }
}

/** Takes the same time wherever they differ. */
function sameText(a: string, b: string): boolean {
    const hash = (text: string) => createHash("sha256").update(text).digest()
    return timingSafeEqual(hash(a), hash(b))
}

function listen(server: Server, port: number, host: string): Promise<void> {
    return new Promise((resolve, reject) => {
        server.once("error", reject)
        server.listen(port, host, () => {
            server.off("error", reject)
            resolve()
        })
    })
}

async function toRequest(incoming: IncomingMessage, signal: AbortSignal): Promise<Request> {
    const headers = new Headers()
    for (const [name, value] of Object.entries(incoming.headers)) {
        for (const one of Array.isArray(value) ? value : [value ?? ""]) {
            headers.append(name, one)
        }
    }
    const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD"
    // the host is checked from its header, so what the URL says does not matter
    return new Request(new URL(incoming.url ?? "/", "http://localhost"), {
        method: incoming.method ?? "GET",
        headers,
        signal,
        ...(hasBody ? { body: Readable.toWeb(incoming) as unknown as BodyInit, duplex: "half" } : {}),
    } as RequestInit)
}

async function send(response: Response, outgoing: ServerResponse): Promise<void> {
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    if (!response.body) {
        outgoing.end()
        return
    }
    for await (const chunk of Readable.fromWeb(response.body as unknown as ReadableStream)) {
        outgoing.write(chunk)
    }
    outgoing.end()
}
