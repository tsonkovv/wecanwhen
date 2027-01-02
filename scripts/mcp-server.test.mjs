import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agentFacts } from "../src/lib/agents/facts";
import { CARD_PATH, writeCard } from "./mcp-card.mjs";

const FACTS = {
  name: "WeCanWhen", url: "https://wecanwhen.app/", summary: "A planner.", contact: "mail@example.com", profiles: [],
  languages: [{ code: "en", name: "English", url: "https://wecanwhen.app/" }],
  plans: {
    free: { sharedSpaces: 2, peopleInBigSpace: 4, peopleInSmallSpace: 2 },
    pro: { per: "shared space", people: 8 },
    founding: { yearlyForFirstGroups: 10, yearlyPriceStays: "while it runs", lifetimePlaces: 3, lifetimeFirstPlaces: 1, until: "2999-01-01" },
    currencyRule: "CZK in Czechia, EUR elsewhere",
    prices: {
      EUR: { free: 0, proMonthly: 1.5, proYearly: 15, proYearlyFounding: 10, lifetimeFoundingFirst: 20, lifetimeFounding: 30 },
      CZK: { free: 0, proMonthly: 40, proYearly: 400, proYearlyFounding: 300, lifetimeFoundingFirst: 500, lifetimeFounding: 700 },
    },
  },
  uses: [{ name: "Couples planner", url: "https://wecanwhen.app/couples-planner" }],
  help: [
    { id: "a", topic: "rota", topicTitle: "Shifts", q: "How?", a: "Paint.", url: "https://wecanwhen.app/app/paint" },
    { id: "b", topic: "pro", topicTitle: "Pro", q: "Cancel?", a: "Any time." },
  ],
};
const page = (path, title, language) => ({ path, url: `https://wecanwhen.app${path}`, md: `${path === "/" ? "/index" : path}.md`, title, description: `${title}.`, language });
const PAGES = [page("/", "Home", "en"), page("/cs/about", "O nás", "cs")];
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const M = "io.modelcontextprotocol/";

describe.skipIf(spawnSync("php", ["-v"]).status !== 0)("the public MCP server (WCW-264)", () => {
  const dir = mkdtempSync(join(tmpdir(), "wcw-mcp-"));
  let php, url;

  beforeAll(async () => {
    mkdirSync(join(dir, "md/cs"), { recursive: true });
    cpSync(new URL("../public/mcp.php", import.meta.url), join(dir, "mcp.php"));
    writeFileSync(join(dir, "md/facts.json"), JSON.stringify(FACTS));
    writeFileSync(join(dir, "md/index.json"), JSON.stringify(PAGES));
    writeFileSync(join(dir, "md/index.markdown"), "# Home\n");
    writeFileSync(join(dir, "md/cs/about.markdown"), "# O nás\n");
    writeFileSync(join(dir, "md/secret.markdown"), "not in the list");
    writeFileSync(join(dir, "version.json"), JSON.stringify({ version: "1.2.3" }));
    const port = await new Promise((ok) => {
      const s = createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => ok(port));
      });
    });
    url = `http://127.0.0.1:${port}/mcp.php`;
    php = spawn("php", ["-S", `127.0.0.1:${port}`, "-t", dir], { stdio: "ignore" });
    for (let i = 0; i < 100; i++) {
      if (await fetch(url).catch(() => null)) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("php did not start");
  });
  afterAll(() => {
    php?.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const post = async (body, headers = {}) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, headers: r.headers, text, json: text ? JSON.parse(text) : null };
  };
  const rpc = (method, params, headers = { "MCP-Protocol-Version": "2025-11-25" }) => post({ jsonrpc: "2.0", id: 7, method, ...(params && { params }) }, headers);
  const call = (name, args, headers) => rpc("tools/call", { name, ...(args !== undefined && { arguments: args }) }, headers);
  /** A request of 2026-07-28: version and capabilities in the body, the same again in the headers. */
  const modern = (method, params = {}, { headers = {}, meta = {} } = {}) =>
    rpc(method, { ...params, _meta: { [`${M}protocolVersion`]: "2026-07-28", [`${M}clientCapabilities`]: {}, ...meta } }, {
      "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": method, ...(params.name && { "Mcp-Name": params.name }), ...headers,
    });
  const init = (protocolVersion) => rpc("initialize", { protocolVersion, capabilities: {}, clientInfo: { name: "t", version: "1" } }, {});

  it("agrees on a version, keeps no session and takes notifications", async () => {
    for (const v of VERSIONS) expect((await init(v)).json.result.protocolVersion).toBe(v);
    for (const v of ["2024-11-05", "2099-01-01"]) expect((await init(v)).json.result.protocolVersion).toBe(VERSIONS[0]);
    const r = await init(VERSIONS[0]);
    expect(r.json).toEqual({ jsonrpc: "2.0", id: 7, result: { protocolVersion: VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "wecanwhen", title: "WeCanWhen", version: "1.2.3" } } });
    for (const h of ["mcp-session-id", "set-cookie", "x-powered-by"]) expect(r.headers.get(h)).toBeNull();
    expect(r.headers.get("content-type")).toBe("application/json");
    const note = await post({ jsonrpc: "2.0", method: "notifications/initialized" }, { "MCP-Protocol-Version": "2025-11-25" });
    expect([note.status, note.text]).toEqual([202, ""]);
    expect((await rpc("ping")).json.result).toEqual({});
  });

  it("has a card that says what the server says", async () => {
    writeCard(dir);
    const card = JSON.parse(readFileSync(join(dir, CARD_PATH), "utf8"));
    const { result } = (await init("2099-01-01")).json;
    expect({ protocolVersion: card.protocolVersion, capabilities: card.capabilities, serverInfo: card.serverInfo }).toEqual(result);
    const old = (await modern("tools/list", {}, { headers: { "MCP-Protocol-Version": "1900-01-01" }, meta: { [`${M}protocolVersion`]: "1900-01-01" } })).json.error;
    expect(card.supportedProtocolVersions).toEqual(old.data.supported);
    expect(card.name).toBe(card.serverInfo.name);
    expect(card.url).toBe(card.transport.endpoint);
  });

  it("lists five read-only tools that take only values from a list", async () => {
    const { tools } = (await rpc("tools/list")).json.result;
    expect(tools.map((t) => t.name)).toEqual(["about_wecanwhen", "get_prices", "get_help", "list_pages", "read_page"]);
    for (const t of tools) {
      expect(t.annotations).toMatchObject({ readOnlyHint: true, openWorldHint: false });
      expect(t.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
      for (const p of Object.values(t.inputSchema.properties ?? {})) expect(p.enum.length).toBeGreaterThan(0);
    }
    const enums = Object.assign({}, ...tools.map((t) => t.inputSchema.properties ?? {}));
    expect(enums.currency.enum).toEqual(["EUR", "CZK"]);
    expect(enums.topic.enum).toEqual(["rota", "pro"]);
    expect(enums.language.enum).toEqual(["en", "cs"]);
    expect(enums.path.enum).toEqual(["/", "/cs/about"]);
    expect((await rpc("tools/list", { cursor: "x" })).json.error.code).toBe(-32602);
  });

  it("answers every tool", async () => {
    const data = async (name, args) => {
      const { result } = (await call(name, args)).json;
      expect(result.isError).toBe(false);
      expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
      return result.structuredContent;
    };
    const about = await data("about_wecanwhen");
    expect(about).toMatchObject({ summary: FACTS.summary, contact: FACTS.contact, uses: FACTS.uses });
    expect(about.plans ?? about.help).toBeUndefined();
    expect(await data("get_prices", { currency: "CZK" })).toEqual({
      currency: "CZK", currencyRule: FACTS.plans.currencyRule,
      free: { price: 0, ...FACTS.plans.free }, pro: { monthly: 40, yearly: 400, ...FACTS.plans.pro },
      founding: {
        until: "2999-01-01", onlyWhilePlacesAreLeft: true, proYearly: { price: 300, forFirstGroups: 10, priceStays: "while it runs" },
        proLifetimePaidOnce: { places: 3, price: 700, priceForFirstPlaces: 500, firstPlaces: 1 },
      },
    });
    expect(await data("get_help", { topic: "rota" })).toEqual({ topic: "rota", questions: [{ q: "How?", a: "Paint.", url: FACTS.help[0].url }] });
    expect((await data("list_pages", {})).pages.map((p) => p.path)).toEqual(["/", "/cs/about"]);
    expect((await data("list_pages", { language: "cs" })).pages).toEqual([{ path: "/cs/about", url: PAGES[1].url, title: "O nás", description: "O nás.", language: "cs" }]);
    expect((await call("read_page", { path: "/" })).json.result.content).toEqual([{ type: "text", text: "# Home\n" }]);
    expect((await call("read_page", { path: "/cs/about" })).json.result.content[0].text).toBe("# O nás\n");
  });

  it("works with the facts the website really builds, and drops the founding offers after their last day", async () => {
    const real = agentFacts();
    const put = (f) => writeFileSync(join(dir, "md/facts.json"), JSON.stringify(f));
    try {
      put(real);
      for (const [currency, p] of Object.entries(real.plans.prices)) {
        const got = (await call("get_prices", { currency })).json.result.structuredContent;
        expect([got.free.price, got.pro.monthly, got.pro.yearly, got.pro.people]).toEqual([p.free, p.proMonthly, p.proYearly, real.plans.pro.people]);
      }
      for (const topic of new Set(real.help.map((h) => h.topic))) {
        const got = (await call("get_help", { topic })).json.result.structuredContent;
        expect(got.questions.map((q) => q.q)).toEqual(real.help.filter((h) => h.topic === topic).map((h) => h.q));
      }
      put({ ...FACTS, plans: { ...FACTS.plans, founding: { ...FACTS.plans.founding, until: "2000-01-01" } } });
      expect((await call("get_prices", { currency: "EUR" })).json.result.structuredContent.founding).toBeUndefined();
    } finally {
      put(FACTS);
    }
  });

  it("reads only the pages in the list", async () => {
    for (const path of ["/secret", "/../mcp", "../version", "/md/../../etc/passwd", "/cs/../secret", "/%2e%2e/version", "/index", "/\0", "", "/cs/about/", "file:///etc/passwd"]) {
      const r = (await call("read_page", { path })).json.result;
      expect(r.isError, path).toBe(true);
      expect(r.content[0].text).toBe("Wrong value for path. One of: /, /cs/about");
    }
  });

  it("refuses wrong arguments: a tool result from 2025-11-25, a protocol error before", async () => {
    const wrong = [["get_prices", {}], ["get_prices", { currency: "GBP" }], ["get_prices", { currency: ["EUR"] }], ["get_prices", { currency: 0 }], ["get_help", { topic: "rota", x: 1 }], ["about_wecanwhen", { a: 1 }], ["list_pages", { language: null }]];
    for (const [name, args] of wrong) {
      expect((await call(name, args)).json.result.isError, JSON.stringify(args)).toBe(true);
      expect((await call(name, args, { "MCP-Protocol-Version": "2025-06-18" })).json.error.code).toBe(-32602);
    }
    for (const r of [await call("nope", {}), await call(3, {}), await call("get_prices", ["EUR"]), await call("get_prices", "EUR"), await rpc("tools/call"), await rpc("tools/list", [1])]) {
      expect([r.status, r.json.error.code, r.json.id]).toEqual([200, -32602, 7]);
    }
  });

  it("gives the right error for a bad request", async () => {
    const code = async (r) => [(await r).status, (await r).json.error.code];
    for (const m of ["nope", "server/discover", "resources/list", "prompts/get"]) expect(await code(rpc(m))).toEqual([200, -32601]);
    for (const b of ["{", "", "nope", "[".repeat(100)]) expect(await code(post(b))).toEqual([400, -32700]);
    for (const b of ["1", "null", '"x"', {}, { jsonrpc: "1.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: null, method: "ping" }, { jsonrpc: "2.0", id: 1.5, method: "ping" }, { jsonrpc: "2.0", id: 1, method: 5 }]) {
      expect(await code(post(b)), JSON.stringify(b)).toEqual([400, -32600]);
    }
    expect(await code(post("{}", { "Content-Type": "text/plain" }))).toEqual([415, -32600]);
    const big = { jsonrpc: "2.0", id: 1, method: "ping", params: { x: "y".repeat(65536) } };
    expect(await code(post(big))).toEqual([413, -32600]);
    const stream = new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(JSON.stringify(big))), c.close()) });
    const chunked = await fetch(url, { method: "POST", duplex: "half", headers: { "Content-Type": "application/json" }, body: stream }).catch(() => null);
    expect(chunked?.status).not.toBe(200);
    expect(await code(rpc("ping", undefined, { "MCP-Protocol-Version": "1999-01-01" }))).toEqual([400, -32022]);
  });

  it("answers POST only, from any website", async () => {
    for (const method of ["GET", "HEAD", "DELETE", "PUT"]) {
      const r = await fetch(url, { method });
      expect([r.status, r.headers.get("allow")]).toEqual([405, "POST, OPTIONS"]);
    }
    const o = await fetch(url, { method: "OPTIONS", headers: { Origin: "https://example.com", "Access-Control-Request-Method": "POST" } });
    expect([o.status, await o.text(), o.headers.get("access-control-allow-origin"), o.headers.get("access-control-allow-credentials")]).toEqual([204, "", "*", null]);
    expect(o.headers.get("access-control-allow-headers")).toMatch(/Content-Type.*MCP-Protocol-Version.*Mcp-Method.*Mcp-Name/);
    expect((await rpc("ping", undefined, { Origin: "https://example.com" })).headers.get("access-control-allow-origin")).toBe("*");
  });

  it("takes batches only in the version that has them", async () => {
    const ping = (id) => ({ jsonrpc: "2.0", id, method: "ping" });
    const note = { jsonrpc: "2.0", method: "notifications/initialized" };
    expect((await post([ping(1), note, { jsonrpc: "2.0", id: 2, method: "nope" }])).json).toMatchObject([{ id: 1, result: {} }, { id: 2, error: { code: -32601 } }]);
    expect((await post([note])).status).toBe(202);
    expect((await post([{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }])).json[0].error.code).toBe(-32600);
    for (const b of [[], Array.from({ length: 11 }, (_, i) => ping(i))]) expect((await post(b)).json.error.code).toBe(-32600);
    expect((await post([ping(1)], { "MCP-Protocol-Version": "2025-06-18" })).json.error.code).toBe(-32600);
  });

  it("speaks 2026-07-28 without a handshake", async () => {
    const server = { [`${M}serverInfo`]: { name: "wecanwhen", title: "WeCanWhen", version: "1.2.3" } };
    const hour = { ttlMs: 3600000, cacheScope: "public" };
    expect((await modern("server/discover")).json.result).toEqual({ resultType: "complete", supportedVersions: ["2026-07-28", ...VERSIONS], capabilities: { tools: {} }, ...hour, _meta: server });
    expect((await modern("tools/list")).json.result).toMatchObject({ resultType: "complete", ...hour, _meta: server, tools: [{ name: "about_wecanwhen" }, {}, {}, {}, {}] });
    const read = { name: "read_page", arguments: { path: "/" } };
    const ok = { resultType: "complete", content: [{ type: "text", text: "# Home\n" }], isError: false, _meta: server };
    expect((await modern("tools/call", read)).json.result).toEqual(ok);
    expect((await modern("tools/call", read, { headers: { "Mcp-Name": `=?base64?${btoa("read_page")}?=` } })).json.result).toEqual(ok);
    expect((await modern("tools/call", { name: "read_page", arguments: { path: "/x" } })).json.result).toMatchObject({ resultType: "complete", isError: true });

    const code = async (r) => [(await r).status, (await r).json.error.code];
    for (const m of ["ping", "initialize", "subscriptions/listen", "nope"]) expect(await code(modern(m))).toEqual([404, -32601]);
    expect(await code(modern("tools/list", {}, { headers: { "Mcp-Method": "tools/call" } }))).toEqual([400, -32020]);
    expect(await code(modern("tools/call", read, { headers: { "Mcp-Name": "get_help" } }))).toEqual([400, -32020]);
    expect(await code(modern("tools/list", {}, { headers: { "MCP-Protocol-Version": "2025-11-25" } }))).toEqual([400, -32020]);
    expect(await code(modern("tools/list", {}, { headers: { "MCP-Protocol-Version": "" } }))).toEqual([400, -32020]);
    expect(await code(modern("tools/list", {}, { meta: { [`${M}clientCapabilities`]: undefined } }))).toEqual([400, -32602]);
    expect(await code(rpc("tools/list", {}, { "MCP-Protocol-Version": "2026-07-28", "Mcp-Method": "tools/list" }))).toEqual([400, -32602]);
  });

  it("says only that it failed when a file is missing", async () => {
    rmSync(join(dir, "md/cs/about.markdown"));
    const r = await call("read_page", { path: "/cs/about" });
    expect([r.status, r.json]).toEqual([500, { jsonrpc: "2.0", id: 7, error: { code: -32603, message: "Internal error" } }]);
    rmSync(join(dir, "version.json"));
    expect((await init(VERSIONS[0])).json.result.serverInfo.version).toBe("0");
  });
});
