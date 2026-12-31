# Connect your agent

Ragall is the retrieval tool, not the agent. Your agent (Claude, ChatGPT, or one you wrote) decides what to search for and
when it has enough. Ragall runs the search it composed, as an MCP server.

This guide uses the [kid science lessons](../samples/kid_science_studies/README.md). For your own data, see
[Your own server](#your-own-server).

## 1. Run the data server first

The agent does not start Ragall for you here: it connects to a server that is **already running**. Keep it running for as
long as agents use it.

```sh
cd nodejs
npm install
npm run sample:kids         # once: fill the database. Needs Ollama the first time
npm run sample:kids:serve   # keep this running
```

It prints `the lessons are served at http://127.0.0.1:8787/mcp`. Only this computer can reach it.

| Variable | Use it to |
| --- | --- |
| `PORT` | listen on another port |
| `HOST` | `0.0.0.0` lets other computers connect. It refuses to start this way without `MCP_TOKEN` |
| `MCP_TOKEN` | require `Authorization: Bearer <token>` on every request |
| `MCP_ALLOWED_HOSTS` | accept requests addressed to other host names than localhost, separated by commas. A tunnel needs this |

**There is no access control beyond that token:** whoever can connect can search everything that was seeded.

## 2. Which address the agent needs

| Agent | Where it connects from | Address |
| --- | --- | --- |
| Claude Code, your own agent, most IDEs | your computer | `http://127.0.0.1:8787/mcp` |
| Claude (web, desktop, mobile), as a custom connector | Anthropic's servers | a public `https://` address |
| ChatGPT | OpenAI's servers | a public `https://` address, or OpenAI's tunnel |

### A public address for a server on your computer

Use a tunnel, or host the server. With [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/), for example:

```sh
cloudflared tunnel --url http://127.0.0.1:8787     # prints https://<name>.trycloudflare.com
```

Then restart the server with that name, without `https://`:

```sh
MCP_ALLOWED_HOSTS=<name>.trycloudflare.com npm run sample:kids:serve
```

PowerShell: `$env:MCP_ALLOWED_HOSTS = "<name>.trycloudflare.com"; npm run sample:kids:serve`

The address for the agent is `https://<name>.trycloudflare.com/mcp`. Anyone who has it can search, unless you also set
`MCP_TOKEN`. Do not do this with private data, and stop the tunnel when you are done.

## 3. Add it to the agent

The menus below were checked in December 2026, and may have moved since.

### Claude Code

```sh
claude mcp add --transport http kid-science http://127.0.0.1:8787/mcp
```

With a token, add `--header "Authorization: Bearer <token>"`. Then ask a question in `claude`, or `/mcp` to see its state.
[Documentation](https://code.claude.com/docs/en/mcp)

### Claude on the web, desktop and mobile

Add a custom connector in the connector settings, with the public address. If you set `MCP_TOKEN`, add it as a request
header. In a Team or Enterprise organization, an owner has to add it.
[Documentation](https://support.claude.com/en/articles/11175166-getting-started-with-custom-connectors-using-remote-mcp)

### Claude Desktop, without a separate server

Claude Desktop can also start its own copy over stdio, which needs no public address. Use the configuration in the
[sample's README](../samples/kid_science_studies/README.md#one-server-per-client-over-stdio).

### ChatGPT

On the web, open [Plugins](https://chatgpt.com/plugins), press the plus button, then **Add custom MCP server**, and give it
the public address. Your workspace may have to allow this first. It may not offer a fixed bearer token: then leave
`MCP_TOKEN` out, and serve only what may be public. To keep the server private, OpenAI has a
[tunnel of its own](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels).
[Documentation](https://developers.openai.com/api/docs/guides/custom-mcp-server.md)

### Your own agent

Any MCP client works. [`agent.mts`](../samples/kid_science_studies/agent.mts) is a complete one over a local Ollama model:

```sh
npm run sample:kids:agent -- "why do birds migrate?" --url http://127.0.0.1:8787/mcp
```

What it does, and what yours should do too:

1. Connect, then put `client.getInstructions()` in the system prompt: it says what the data is.
2. Give the model the tools of `client.listTools()`.
3. Run each tool that it calls, and give it the result. **Give it the errors too**: they say what to fix.
4. Stop when it answers instead of calling a tool, or after a number of turns.

## 4. Check that it works

Ask: *"Using the kid science lessons: why do some birds leave in winter, and what movement of the Earth causes winter?"*

A good run reads `pipe_guide`, may look up keywords, calls `pipe`, and names the lessons it used. If the agent answers without
calling a tool, tell it to use the lessons.

| Problem | Likely cause |
| --- | --- |
| It cannot connect | The server is not running, or a cloud agent was given `127.0.0.1` |
| 403, "Invalid Host" | The host name is not in `MCP_ALLOWED_HOSTS` |
| 401 | The token is missing or different |
| `bm25` finds nothing | Keywords match only as stored: the agent should call `bm25_keywords` first |
| The lessons come without text | The pipe must end with `rerank`, or with `source` and `includeSource: true` |

## Your own server

```typescript
import { createMcpServer, serveHttp } from "ragall/libraries/mcp"

const running = await serveHttp(() => createMcpServer({
    stepCatalog, bm25AnchorRepo, metadataAnchorRepo,
    instructions: "What the content is, what the metadata keys mean, which graph tags there are.",
}), { port: 8787 })
console.log(running.url)
```

Create the repositories and the `StepCatalog` once, outside the function: it runs for every request. `instructions` is worth
writing well, because the guide explains the steps and not your data.
