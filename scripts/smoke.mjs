#!/usr/bin/env node
/**
 * Post-deployment smoke test for the public site.
 *
 *   node scripts/smoke.mjs https://wecanwhen.app [--expect-version 0.4.0] [--wait 900] [--local]
 *
 * --expect-version  fail unless /version.json reports this version
 * --wait <seconds>  keep polling /version.json until the expected version is live
 *                   (Hostinger pulls the release branch asynchronously)
 * --local           skip checks that only Apache/HTTPS provide (HSTS)
 *
 * Exit 0 = all checks passed. Prints one line per check.
 */
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const base = (args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--")) ?? "https://wecanwhen.app").replace(/\/$/, "");
const expectVersion = flag("--expect-version");
const waitSeconds = Number(flag("--wait") ?? 0);
const local = args.includes("--local");

const results = [];
const check = (ok, label, detail = "") => {
  results.push({ ok, label });
  console.log(`${ok ? "✓" : "✗"} ${label}${detail ? ` — ${detail}` : ""}`);
  return ok;
};

async function get(path, init = {}) {
  let last;
  // Hostinger sometimes drops a connection from GitHub runners (ETIMEDOUT);
  // retry with growing pauses (~35 s in all) before calling it a failure.
  for (let i = 0; i < 4; i++) {
    try {
      return await fetch(base + path, { redirect: "manual", cache: "no-store", headers: { "user-agent": "wecanwhen-smoke/1" }, signal: AbortSignal.timeout(30_000), ...init });
    } catch (e) {
      last = e;
      if (i < 3) await new Promise((r) => setTimeout(r, 5000 * 2 ** i));
    }
  }
  throw new Error(`${path}: ${last?.cause?.code ?? last?.message}`);
}

async function liveVersion() {
  const res = await get(`/version.json?t=${Date.now()}`);
  if (!res.ok) return { status: res.status };
  return { status: res.status, info: await res.json() };
}

// While waiting for a deploy, a timeout or refused connection means "not live yet",
// not "give up": keep polling until --wait runs out, then report the last error.
async function liveVersionOrError() {
  try {
    return await liveVersion();
  } catch (e) {
    return { status: 0, error: e.message };
  }
}

async function main() {
  console.log(`Smoke test ${base}${expectVersion ? ` (expecting ${expectVersion})` : ""}`);

  // 1. The expected release is live (wait for the host to pick it up).
  const waiting = expectVersion && waitSeconds > 0;
  let v = waiting ? await liveVersionOrError() : await liveVersion();
  if (waiting) {
    const until = Date.now() + waitSeconds * 1000;
    while (v.info?.version !== expectVersion && Date.now() < until) {
      console.log(`  … live version is ${v.info?.version ?? v.error ?? `HTTP ${v.status}`}, waiting for ${expectVersion}`);
      await new Promise((r) => setTimeout(r, 20_000));
      v = await liveVersionOrError();
    }
    if (v.error) throw new Error(`${v.error} (still unreachable after waiting ${waitSeconds}s)`);
  }
  check(v.status === 200 && !!v.info?.version, "version.json is served", v.info ? `${v.info.version} (${v.info.commit})` : `HTTP ${v.status}`);
  if (expectVersion) check(v.info?.version === expectVersion, `live version is ${expectVersion}`, `found ${v.info?.version ?? "none"}`);

  // 2. Pages.
  for (const [path, marker] of [["/", "WeCanWhen"], ["/app", "WeCanWhen"], ["/app/calendar", "WeCanWhen"], ["/app/find-time", "WeCanWhen"], ["/offline", "offline"], ["/privacy", "Privacy policy"], ["/terms", "Terms of use"]]) {
    const res = await get(path);
    const body = res.ok ? await res.text() : "";
    check(res.status === 200 && /text\/html/.test(res.headers.get("content-type") ?? "") && body.includes(marker), `page ${path} renders`, `HTTP ${res.status}`);
    if (path === "/") {
      // 3. Hashed assets referenced by the page exist and are immutable.
      const asset = body.match(/\/_next\/static\/[^"'\s)\\]+\.js/)?.[0];
      if (check(!!asset, "home page references a build script")) {
        const a = await get(asset);
        check(a.status === 200, `script ${asset} is served`, `HTTP ${a.status}`);
        check(/immutable/.test(a.headers.get("cache-control") ?? ""), "hashed assets are cached as immutable", a.headers.get("cache-control") ?? "no Cache-Control");
      }
      // 4. Security headers from .htaccess.
      const h = res.headers;
      check(h.get("x-content-type-options") === "nosniff", "X-Content-Type-Options: nosniff");
      check(h.get("x-frame-options") === "DENY", "X-Frame-Options: DENY");
      check(!!h.get("referrer-policy"), "Referrer-Policy set");
      if (!local) check(/max-age=\d+/.test(h.get("strict-transport-security") ?? ""), "Strict-Transport-Security set");
    }
  }

  // 5. PWA: manifest identity must never change (it would split installs), worker must revalidate.
  const m = await get("/manifest.webmanifest");
  let manifest = null;
  try {
    manifest = await m.json();
  } catch {}
  check(m.status === 200 && manifest?.id === "/app" && manifest?.scope === "/" && manifest?.start_url?.startsWith("/app") && manifest?.display === "standalone", "manifest keeps id /app, scope /, standalone");

  const sw = await get("/sw.js");
  const swText = sw.ok ? await sw.text() : "";
  const swVersion = swText.match(/const VERSION = "([^"]+)";/)?.[1];
  check(sw.status === 200 && /javascript/.test(sw.headers.get("content-type") ?? ""), "sw.js served as JavaScript", `HTTP ${sw.status}`);
  check(/no-cache|no-store|max-age=0/.test(sw.headers.get("cache-control") ?? ""), "sw.js is not cached by the browser", sw.headers.get("cache-control") ?? "no Cache-Control");
  check(!!swVersion && swVersion !== "unstamped", "sw.js is stamped with a release version", swVersion);
  if (v.info?.swVersion) check(swVersion === v.info.swVersion, "sw.js matches version.json", `${swVersion} vs ${v.info.swVersion}`);

  // www is not a second copy of the site (WCW-213): same page on the main address.
  if (new URL(base).hostname === "wecanwhen.app") {
    const www = await fetch("https://www.wecanwhen.app/t", { redirect: "manual" });
    check(www.status === 301 && www.headers.get("location") === "https://wecanwhen.app/t", "www redirects to wecanwhen.app", `HTTP ${www.status} ${www.headers.get("location") ?? ""}`);
  }

  // 6. For AI agents (WCW-264). The monitor runs this from main, so only once the live version has them.
  const pages = await get("/md/index.json");
  if (pages.status === 200) {
    const type = (r) => r.headers.get("content-type") ?? "";
    const llms = await get("/llms.txt");
    check(llms.status === 200 && /text\/plain/.test(type(llms)) && (await llms.text()).startsWith("# WeCanWhen"), "llms.txt is served", `HTTP ${llms.status}`);
    const listed = await pages.json();
    for (const path of ["/index.md", "/about.md"]) {
      const res = await get(path);
      check(res.status === 200 && /text\/markdown/.test(type(res)) && /no-store/.test(res.headers.get("cache-control") ?? ""), `${path} is Markdown and never kept`, `HTTP ${res.status} ${type(res)}`);
    }
    // Right after the Markdown, a browser still gets the page: no cache in between mixes them up.
    const asked = await get("/", { headers: { accept: "text/markdown", "user-agent": "wecanwhen-smoke/1" } });
    check(/text\/markdown/.test(type(asked)) && (await asked.text()).includes("# "), "/ gives Markdown to whoever asks for it", type(asked));
    const page = await get("/", { headers: { accept: "text/html,application/xhtml+xml,*/*;q=0.8", "user-agent": "wecanwhen-smoke/1" } });
    check(/text\/html/.test(type(page)) && /accept(,|$)/i.test((page.headers.get("vary") ?? "").replace(/\s/g, "")), "/ gives a browser the page", `${type(page)}, Vary: ${page.headers.get("vary")}`);
    check((page.headers.get("link") ?? "").includes('</llms.txt>; rel="describedby"'), "/ has the Link header", page.headers.get("link") ?? "none");
    const card = await get("/.well-known/mcp/server-card.json");
    const about = card.status === 200 ? await card.json() : null;
    check(about?.serverInfo?.version === v.info?.version && card.headers.get("access-control-allow-origin") === "*", "the MCP server card is of this version", about?.serverInfo?.version);
    // serve-static can't run PHP.
    if (!local) {
      const rpc = { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "wecanwhen-smoke", version: "1" } } }) };
      const mcp = await get("/mcp", rpc);
      const hello = mcp.status === 200 ? (await mcp.json()).result : null;
      check(JSON.stringify(hello?.serverInfo) === JSON.stringify(about?.serverInfo), "the MCP server answers as its card says", `HTTP ${mcp.status}`);
      const read = await get("/mcp", { ...rpc, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "read_page", arguments: { path: listed[0].path } } }) });
      check(read.status === 200 && !(await read.json()).result?.isError, "the MCP server reads a page", `HTTP ${read.status}`);
    }
  }

  // 7. Unknown paths 404; internal files are never public.
  const nf = await get(`/smoke-check-missing-${Date.now()}`);
  check(nf.status === 404, "unknown path returns 404", `HTTP ${nf.status}`);
  for (const path of ["/.htaccess", "/.git/config", "/.env", "/package.json", "/CLAUDE.md", "/RELEASE-STATUS.md", "/docs/founder-kit/PRODUCT-CONTRACT.md", "/src/lib/store.ts"]) {
    const res = await get(path);
    check(res.status === 403 || res.status === 404, `${path} is not public`, `HTTP ${res.status}`);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(failed.length ? `\n✗ ${failed.length} of ${results.length} checks failed` : `\n✓ all ${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`✗ smoke test could not run: ${e.message}`);
  process.exit(2);
});
