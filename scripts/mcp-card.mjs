#!/usr/bin/env node
/**
 * Writes out/.well-known/mcp/server-card.json (WCW-264): where the public MCP server is (public/mcp.php) and what it
 * says about itself, in the SEP-1649 shape, so a client can find it without asking it. Runs after stamp-release.mjs,
 * because the version comes from version.json. scripts/mcp-server.test.mjs compares the card with the server's answers.
 * Usage: node scripts/mcp-card.mjs out
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const CARD_PATH = ".well-known/mcp/server-card.json";
const SITE = "https://wecanwhen.app";

export const mcpCard = (version) => ({
  $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
  version: "1.0", // of the card format
  protocolVersion: "2025-11-25", // what the server answers to `initialize`; the newest version has no handshake
  supportedProtocolVersions: ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"],
  name: "wecanwhen",
  url: `${SITE}/mcp`,
  serverInfo: { name: "wecanwhen", title: "WeCanWhen", version },
  description: "Public facts about WeCanWhen: what it is, prices, help and the website's pages. Read only.",
  iconUrl: `${SITE}/icons/icon-512.png`,
  documentationUrl: `${SITE}/llms.txt`,
  transport: { type: "streamable-http", endpoint: `${SITE}/mcp` },
  capabilities: { tools: {} },
  authentication: { required: false, schemes: [] },
  tools: ["dynamic"], // ask tools/list: the topics and pages in the schemas come from the build
});

export function writeCard(dir) {
  const file = join(dir, CARD_PATH);
  mkdirSync(dirname(file), { recursive: true });
  const card = mcpCard(JSON.parse(readFileSync(join(dir, "version.json"), "utf8")).version);
  writeFileSync(file, JSON.stringify(card, null, 2) + "\n");
  return card;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] ?? "out";
  console.log(`✓ ${join(dir, CARD_PATH)}: version ${writeCard(dir).serverInfo.version}`);
}
