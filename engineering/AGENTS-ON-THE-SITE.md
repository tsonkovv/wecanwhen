# The website for AI agents (WCW-264, WCW-D167)

What an AI app or agent can read and use on https://wecanwhen.app. Everything here is public, read only and already
on the site. One source for the facts: `src/lib/agents/facts.ts`, built into `/md/facts.json`.

| Part | Address | Built by | Tested by | Switch off |
| --- | --- | --- | --- | --- |
| Facts | `/md/facts.json` | `src/app/md/facts.json/route.ts` | the tests of the parts below | the other parts need it |
| Overview | `/llms.txt` | `src/lib/agents/llms.ts` | `llms.test.ts` | delete `src/app/llms.txt` and the `Link` headers in `public/.htaccess` |
| Pages as Markdown | `/about.md`, or the page's own address with `Accept: text/markdown` | `scripts/agent-markdown.mjs` after the build | `scripts/htaccess.test.mjs`, `e2e/agent-pages.cjs` | the Markdown rules in `public/.htaccess` |
| Structured data | in each page | `src/lib/site/structuredData.ts` | `structuredData.test.ts` | `JsonLd.tsx` returns null |
| Tools in the browser (WebMCP) | every website page, where the browser offers it | `src/lib/agents/pageTools.ts` | `pageTools.test.ts`, `e2e/page-tools.cjs` | `PageTools.tsx` returns null |
| MCP server | `/mcp` | `public/mcp.php`, copied as it is | `scripts/mcp-server.test.mjs` | see below |
| MCP server card | `/.well-known/mcp/server-card.json` | `scripts/mcp-card.mjs`, after the version stamp | `scripts/mcp-server.test.mjs` | see below |

## The MCP server

One PHP file on Hostinger, next to the static site. It reads `md/facts.json`, `md/index.json`, the Markdown pages and
`version.json`, so a release updates its answers and there is nothing to edit in it when a price or a page changes.

- **Tools:** `about_wecanwhen`, `get_prices`, `get_help`, `list_pages`, `read_page`. Every argument is one value of a
  fixed list. A page is opened only when its path is in `md/index.json`.
- **Protocol:** Streamable HTTP with JSON answers. 2026-07-28 (no handshake) and 2025-11-25, 2025-06-18, 2025-03-26
  (with `initialize`). No session, no stream: GET and DELETE answer 405, and `subscriptions/listen` answers "method
  not found", because there is nothing to subscribe to.
- **Data:** no sign-in, no cookie, nothing stored, no request to anyone. The script writes no log; the host's ordinary
  access log is the same as for every page. Every Origin is allowed on purpose: there is nothing private behind it.
- **Limits:** 64 KB a request, 10 messages a batch. There is no limit per visitor, because that would need a store of
  addresses. If somebody hammers it, block them at Hostinger or switch it off.
- **The card** has the SEP-1649 shape. The accepted successor (SEP-2127) has another shape and another address; the
  site does not have that one.

**Switch it off:** delete `public/mcp.php`, its rule in `public/.htaccess`, the `mcp-card.mjs` step in `build:release`
and the lines about it in `/llms.txt`, then release. At once, without a release: remove `mcp.php` on the server.

**Try it:** `npx @modelcontextprotocol/inspector`, transport Streamable HTTP, address `https://wecanwhen.app/mcp`. Or:

```
curl -s https://wecanwhen.app/mcp -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

**A new protocol version:** add it to `MODERN` or `LEGACY` in `mcp.php` and to the card; the test compares the two.
