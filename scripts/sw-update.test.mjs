// Service worker updates (WCW-095): a new version re-downloads only what changed.
// Files under /_next/static/ are named by their content, so one the device already
// holds from the previous version is copied over instead of fetched again.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const PAGES = ["/app", "/app/calendar", "/app/find-time", "/app/add", "/app/spaces", "/app/space", "/app/budget", "/app/reminders", "/app/you", "/app/settings", "/app/install", "/app/pro", "/app/notifications", "/", "/t", "/offline"];

/** A release: every page loads main + one page chunk; main loads a lazy chunk on demand. */
function site(files) {
  const page = (chunks) => chunks.map((c) => `<script src="${c}"></script>`).join("");
  const out = new Map(Object.entries(files));
  const pageChunks = Object.keys(files).filter((f) => f.endsWith(".js") && !f.includes("lazy"));
  for (const p of PAGES) out.set(p, page(pageChunks));
  for (const f of ["/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"]) if (!out.has(f)) out.set(f, `file ${f}`);
  return out;
}

function device() {
  const stores = new Map(); // cache name -> Map(url -> body)
  const body = (text) => ({ ok: true, clone() { return body(text); }, text: async () => text });
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (k) => stores.delete(k),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return { put: async (u, res) => { m.set(typeof u === "string" ? u : u.url, await res.text()); }, match: async (u) => (m.has(u) ? body(m.get(u)) : undefined) };
    },
  };
  /** Install one release and activate it; returns the URLs downloaded from the network. */
  async function release(version, files, { firstInstall = false } = {}) {
    const fetched = [];
    const handlers = {};
    const self = {
      addEventListener: (t, fn) => { handlers[t] = fn; },
      registration: { active: firstInstall ? null : {} },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      location: { origin: "https://wecanwhen.app" },
    };
    const fetch = async (req) => {
      fetched.push(req.url);
      return files.has(req.url) ? body(files.get(req.url)) : { ok: false, clone() { return this; }, text: async () => "" };
    };
    class Req { constructor(url, init) { this.url = url; this.cache = init?.cache; } }
    const src = readFileSync("public/sw.js", "utf8").replace('const VERSION = "unstamped";', `const VERSION = ${JSON.stringify(version)};`);
    runInNewContext(src, { self, caches, fetch, URL, Response, Request: Req, Set, Promise });
    for (const type of ["install", "activate"]) {
      let p;
      handlers[type]({ waitUntil: (x) => { p = x; } });
      await p;
    }
    return fetched;
  }
  return { stores, release };
}

const V1 = site({
  "/_next/static/chunks/main-aaa.js": 'load("static/chunks/lazy-bbb.js")',
  "/_next/static/chunks/page-ccc.js": "page one",
  "/_next/static/chunks/lazy-bbb.js": "lazy one",
  "/_next/static/chunks/app-ddd.css": "css one",
});
// The next release changes one page chunk; everything else keeps its name.
const V2 = site({
  "/_next/static/chunks/main-aaa.js": 'load("static/chunks/lazy-bbb.js")',
  "/_next/static/chunks/page-eee.js": "page two",
  "/_next/static/chunks/lazy-bbb.js": "lazy one",
  "/_next/static/chunks/app-ddd.css": "css one",
});

describe("sw.js updates", () => {
  it("downloads everything on first install", async () => {
    const d = device();
    const got = await d.release("0.6.0-a", V1, { firstInstall: true });
    expect(got).toEqual(expect.arrayContaining(["/_next/static/chunks/main-aaa.js", "/_next/static/chunks/page-ccc.js", "/_next/static/chunks/lazy-bbb.js", "/app"]));
    expect([...d.stores.get("wcw-static-0.6.0-a").keys()]).toContain("/_next/static/chunks/lazy-bbb.js");
  });

  it("an update downloads the pages and only the files that changed", async () => {
    const d = device();
    await d.release("0.6.0-a", V1, { firstInstall: true });
    const got = await d.release("0.6.1-b", V2);
    const hashed = got.filter((u) => u.startsWith("/_next/static/"));
    expect(hashed).toEqual(["/_next/static/chunks/page-eee.js"]);
    // pages, icons and the manifest are not named by content: always fresh
    expect(got).toEqual(expect.arrayContaining([...PAGES, "/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"]));
  });

  it("the new version still holds every file, so it works offline, and the old cache is gone", async () => {
    const d = device();
    await d.release("0.6.0-a", V1, { firstInstall: true });
    await d.release("0.6.1-b", V2);
    expect([...d.stores.keys()].sort()).toEqual(["wcw-shell-0.6.1-b", "wcw-static-0.6.1-b"]);
    const held = d.stores.get("wcw-static-0.6.1-b");
    expect(held.get("/_next/static/chunks/main-aaa.js")).toBe(V2.get("/_next/static/chunks/main-aaa.js"));
    expect(held.get("/_next/static/chunks/lazy-bbb.js")).toBe("lazy one"); // found by following main, without a download
    expect(held.get("/_next/static/chunks/page-eee.js")).toBe("page two");
    expect(held.has("/_next/static/chunks/page-ccc.js")).toBe(false);
  });

  it("a rollback reuses what the device still holds and fetches the rest", async () => {
    const d = device();
    await d.release("0.6.0-a", V1, { firstInstall: true });
    await d.release("0.6.1-b", V2);
    const got = await d.release("0.6.0-a2", V1);
    expect(got.filter((u) => u.startsWith("/_next/static/"))).toEqual(["/_next/static/chunks/page-ccc.js"]);
    expect(d.stores.get("wcw-static-0.6.0-a2").get("/_next/static/chunks/page-ccc.js")).toBe("page one");
  });
});
