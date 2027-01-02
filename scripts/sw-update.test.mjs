// Service worker updates (WCW-095): a new version re-downloads only what changed.
// Files under /_next/static/ are named by their content, so one the device already
// holds from the previous version is copied over instead of fetched again.
// What is cached ahead (WCW-225): a visit to a public page caches only the offline page;
// the app is cached once it has been opened on the device; analytics never.
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const SW = readFileSync("public/sw.js", "utf8");
const list = (name) => JSON.parse(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`).exec(SW)[1]);
const APP = list("APP_PAGES"); // cached once the app is opened
const PAGES = [...APP, ...list("SITE_PAGES")]; // SITE_PAGES: cached by every visit
const FIXED = ["/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"];
const MAIN = "/_next/static/chunks/main-aaa.js";
const LAZY = "/_next/static/chunks/lazy-bbb.js";
const STATS = "/_next/static/chunks/ph-fff.js";
const LEGACY = "/_next/static/chunks/polyfill-ggg.js";

/** A release: every page loads main + one page chunk; main loads a lazy chunk on demand. */
function site(files, { oldBrowsers = false } = {}) {
  const page = (chunks) => chunks.map((c) => `<script src="${c}"></script>`).join("") + (oldBrowsers ? `<script src="${LEGACY}" noModule=""></script>` : "");
  const out = new Map(Object.entries(files));
  const pageChunks = Object.keys(files).filter((f) => f.endsWith(".js") && !/lazy|ph-|polyfill/.test(f));
  for (const p of PAGES) out.set(p, page(pageChunks));
  for (const f of FIXED) if (!out.has(f)) out.set(f, `file ${f}`);
  return out;
}

function device() {
  const stores = new Map(); // cache name -> Map(url -> body)
  const workers = new Map(); // version -> worker
  const down = new Set(); // URLs the network fails for
  const body = (text) => ({ ok: true, clone() { return body(text); }, text: async () => text });
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (k) => stores.delete(k),
    // like the browser's: reading by cache name never creates the cache
    match: async (u, { cacheName } = {}) => (stores.get(cacheName)?.has(u) ? body(stores.get(cacheName).get(u)) : undefined),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return { put: async (u, res) => { m.set(typeof u === "string" ? u : u.url, await res.text()); }, match: async (u) => (m.has(u) ? body(m.get(u)) : undefined) };
    },
  };
  /**
   * Installs one release and, unless `activate` is false, activates it. `windows`: the pages open
   * in the browser meanwhile; `never`: the analytics list the build stamps in.
   * Returns the URLs downloaded from the network.
   */
  async function release(version, files, { firstInstall = false, windows = ["/app"], never = [], activate = true } = {}) {
    const fetched = [];
    const modes = new Map();
    const holds = new Map(); // URL -> promise this worker's network answers it after
    const handlers = {};
    const self = {
      addEventListener: (t, fn) => { handlers[t] = fn; },
      registration: { active: firstInstall ? null : {} },
      skipWaiting: async () => {},
      clients: { claim: async () => {}, matchAll: async () => windows.map((p) => ({ url: `https://wecanwhen.app${p}` })) },
      location: { origin: "https://wecanwhen.app" },
    };
    const fetch = async (req) => {
      fetched.push(req.url);
      modes.set(req.url, req.cache);
      if (holds.has(req.url)) await holds.get(req.url);
      return files.has(req.url) && !down.has(req.url) ? body(files.get(req.url)) : { ok: false, clone() { return this; }, text: async () => "" };
    };
    class Req { constructor(url, init) { this.url = url; this.cache = init?.cache; } }
    const src = SW
      .replace('const VERSION = "unstamped";', `const VERSION = ${JSON.stringify(version)};`)
      .replace("const NEVER = new Set([]);", `const NEVER = new Set(${JSON.stringify(never)});`);
    runInNewContext(src, { self, caches, fetch, URL, Response, Request: Req, Set, Promise });
    /** Dispatches an event; returns what it asked to be kept alive for (its waitUntil promise). */
    const dispatch = (type, extra = {}) => {
      let p;
      handlers[type]({ waitUntil: (x) => { p = x; }, ...extra });
      return p ?? Promise.resolve();
    };
    const run = async (type, extra = {}) => {
      await dispatch(type, extra);
    };
    const worker = {
      fetched,
      modes,
      holds,
      open: (w) => { windows = w; },
      /** Posts a message; resolves when the worker no longer needs to be kept alive for it. */
      busy: (data) => dispatch("message", { data, ports: [] }),
      activate: () => run("activate"),
      /** Posts a message the way the page does; resolves to the answer on its port, if any. */
      async message(data) {
        let answer;
        await run("message", { data, ports: [{ postMessage: (v) => { answer = v; } }] });
        return answer;
      },
    };
    workers.set(version, worker);
    await run("install");
    if (activate) await run("activate");
    return fetched;
  }
  const entries = (name) => [...(stores.get(name)?.keys() ?? [])];
  return { stores, release, entries, down, worker: (v) => workers.get(v) };
}

const V1 = site({
  [MAIN]: 'load("static/chunks/lazy-bbb.js")',
  "/_next/static/chunks/page-ccc.js": "page one",
  [LAZY]: "lazy one",
  "/_next/static/chunks/app-ddd.css": "css one",
});
// The next release changes one page chunk; everything else keeps its name.
const V2 = site({
  [MAIN]: 'load("static/chunks/lazy-bbb.js")',
  "/_next/static/chunks/page-eee.js": "page two",
  [LAZY]: "lazy one",
  "/_next/static/chunks/app-ddd.css": "css one",
});
// posthog-js is loaded on demand like any lazy chunk; browsers without modules get a polyfill.
const WITH_STATS = site({
  [MAIN]: 'load("static/chunks/lazy-bbb.js");load("static/chunks/ph-fff.js")',
  "/_next/static/chunks/page-ccc.js": "page one",
  [LAZY]: "lazy one",
  [STATS]: "__PosthogExtensions__",
}, { oldBrowsers: true });

describe("sw.js updates", () => {
  it("downloads everything on first install", async () => {
    const d = device();
    const got = await d.release("0.6.0-a", V1, { firstInstall: true });
    expect(got).toEqual(expect.arrayContaining([MAIN, "/_next/static/chunks/page-ccc.js", LAZY, "/app"]));
    expect(d.entries("wcw-static-0.6.0-a")).toContain(LAZY);
  });

  it("an update downloads the pages and only the files that changed", async () => {
    const d = device();
    await d.release("0.6.0-a", V1, { firstInstall: true });
    const got = await d.release("0.6.1-b", V2);
    const hashed = got.filter((u) => u.startsWith("/_next/static/"));
    expect(hashed).toEqual(["/_next/static/chunks/page-eee.js"]);
    // pages, icons and the manifest are not named by content: always fresh
    expect(got).toEqual(expect.arrayContaining([...PAGES, ...FIXED]));
  });

  it("the new version still holds every file, so it works offline, and the old cache is gone", async () => {
    const d = device();
    await d.release("0.6.0-a", V1, { firstInstall: true });
    await d.release("0.6.1-b", V2);
    expect([...d.stores.keys()].sort()).toEqual(["wcw-shell-0.6.1-b", "wcw-static-0.6.1-b"]);
    const held = d.stores.get("wcw-static-0.6.1-b");
    expect(held.get(MAIN)).toBe(V2.get(MAIN));
    expect(held.get(LAZY)).toBe("lazy one"); // found by following main, without a download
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

describe("sw.js caches the app only once it is opened (WCW-225)", () => {
  it("a visit to a public page caches only the offline page and the files it names", async () => {
    const d = device();
    const got = await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    expect(got.sort()).toEqual(["/_next/static/chunks/main-aaa.js", "/_next/static/chunks/page-ccc.js", "/offline"]);
    expect(d.entries("wcw-shell-1.0.0-a")).toEqual(["/offline"]);
    // the page just loaded those files: fetched through the browser's cache, not again from the server
    expect(d.worker("1.0.0-a").modes.get(MAIN)).toBeUndefined();
    expect(d.worker("1.0.0-a").modes.get("/offline")).toBe("reload");
  });

  it("opening the app caches all of it, once, and says when it is complete", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    const w = d.worker("1.0.0-a");
    w.fetched.length = 0;
    expect(await w.message({ type: "APP_OPENED" })).toBe(true);
    expect(w.fetched).toEqual(expect.arrayContaining([...APP, ...FIXED, LAZY]));
    expect(d.entries("wcw-shell-1.0.0-a")).toEqual(expect.arrayContaining([...PAGES, "/__wcw-app-ready"]));
    expect(d.entries("wcw-static-1.0.0-a")).toContain(LAZY);
    w.fetched.length = 0;
    expect(await w.message({ type: "APP_OPENED" })).toBe(true);
    expect(w.fetched).toEqual([]);
  });

  it("a file's name cut in two by the way Next writes a page is read as one (WCW-269)", async () => {
    const d = device();
    const files = new Map(V1);
    // As in a built page: the data is a row of scripts cut by length, here in the middle of the only mention of a file.
    const CUT = "/_next/static/chunks/2sv3pwq-ih_6r.js";
    files.set(CUT, "only named in the data");
    files.set("/app/install", `${V1.get("/app/install")}<script>self.__next_f.push([1,"53:\\"/_next/static/chunks/2sv3pwq-ih_"])</script><script>self.__next_f.push([1,"6r.js\\"\\n54:\\"${MAIN}\\""])</script>`);
    await d.release("1.0.0-a", files, { firstInstall: true, windows: ["/"] });
    const w = d.worker("1.0.0-a");
    expect(await w.message({ type: "APP_OPENED" })).toBe(true);
    expect(w.fetched.filter((u) => u.includes("2sv3pwq"))).toEqual([CUT]);
    expect(d.entries("wcw-static-1.0.0-a")).toContain(CUT);
  });

  it("a file that failed is fetched the next time the app opens, and only that file", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    const w = d.worker("1.0.0-a");
    d.down.add(LAZY);
    expect(await w.message({ type: "APP_OPENED" })).toBe(false);
    expect(d.entries("wcw-shell-1.0.0-a")).not.toContain("/__wcw-app-ready");
    d.down.clear();
    w.fetched.length = 0;
    expect(await w.message({ type: "APP_OPENED" })).toBe(true);
    expect(w.fetched.filter((u) => u.startsWith("/_next/static/"))).toEqual([LAZY]);
  });

  it("never asks for analytics, or for scripts only browsers without modules run", async () => {
    const never = [STATS];
    const pub = device();
    const first = await pub.release("1.0.0-a", WITH_STATS, { firstInstall: true, windows: ["/"], never });
    expect(first).not.toContain(STATS);
    expect(first).not.toContain(LEGACY);
    await pub.worker("1.0.0-a").message({ type: "APP_OPENED" });
    const app = device();
    const all = await app.release("1.0.0-a", WITH_STATS, { firstInstall: true, never });
    for (const got of [pub.worker("1.0.0-a").fetched, all]) {
      expect(got).toContain(LAZY);
      expect(got).not.toContain(STATS);
      expect(got).not.toContain(LEGACY);
    }
    expect(app.entries("wcw-shell-1.0.0-a")).toContain("/__wcw-app-ready");
  });

  it("an update keeps the app on a device whose last version held it, with no app page open", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true });
    const got = await d.release("1.0.1-b", V2, { windows: [] });
    expect(got).toEqual(expect.arrayContaining(APP));
    expect(d.entries("wcw-shell-1.0.1-b")).toEqual(expect.arrayContaining(["/app", "/__wcw-app-ready"]));
    expect(got.filter((u) => u.startsWith("/_next/static/"))).toEqual(["/_next/static/chunks/page-eee.js"]);
  });

  it("an update on a device that only saw public pages stays small", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    const got = await d.release("1.0.1-b", V2, { windows: ["/"] });
    // the offline page and its one changed file; the unchanged one is copied from the old cache
    expect(got.sort()).toEqual(["/_next/static/chunks/page-eee.js", "/offline"]);
    expect(d.entries("wcw-shell-1.0.1-b")).toEqual(["/offline"]);
    expect([...d.stores.keys()].sort()).toEqual(["wcw-shell-1.0.1-b", "wcw-static-1.0.1-b"]);
  });

  it("a version that installs while the running one downloads the app caches the app too", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    const running = d.worker("1.0.0-a");
    let go;
    running.holds.set("/app", new Promise((r) => { go = r; }));
    // the app opens with a link from the home page (the window still reads as "/"), and the running
    // version is the only one to tell; the next one installs before "/app" has arrived
    const opened = running.message({ type: "APP_OPENED" });
    await new Promise((r) => setTimeout(r, 0));
    expect(d.entries("wcw-shell-1.0.0-a")).not.toContain("/app");
    const got = await d.release("1.0.1-b", V2, { windows: ["/"], activate: false });
    expect(got).toEqual(expect.arrayContaining(APP));
    expect(d.entries("wcw-shell-1.0.1-b")).toContain("/__wcw-app-ready");
    go();
    expect(await opened).toBe(true);
  });

  it("a version that takes over without all of the app carries it over from the device, not the network", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    await d.release("1.0.1-b", V2, { windows: ["/"], activate: false });
    expect(d.entries("wcw-shell-1.0.1-b")).toEqual(["/offline"]);
    // only the running version holds the app (the waiting one missed the news, or its own download
    // was cut short); the update then takes over, perhaps offline
    expect(await d.worker("1.0.0-a").message({ type: "APP_OPENED" })).toBe(true);
    const next = d.worker("1.0.1-b");
    next.fetched.length = 0;
    await next.activate();
    expect(next.fetched).toEqual([]);
    expect(d.entries("wcw-shell-1.0.1-b")).toEqual(expect.arrayContaining(PAGES));
    expect(d.entries("wcw-shell-1.0.1-b")).not.toContain("/__wcw-app-ready");
    expect(d.entries("wcw-static-1.0.1-b")).toEqual(expect.arrayContaining([MAIN, LAZY, "/_next/static/chunks/page-ccc.js", ...FIXED]));
    expect([...d.stores.keys()].sort()).toEqual(["wcw-shell-1.0.1-b", "wcw-static-1.0.1-b"]);
    // the next opening of the app downloads this version's own pages; its one new file came with
    // the offline page when it installed
    expect(await next.message({ type: "APP_OPENED" })).toBe(true);
    expect(next.fetched).toEqual(expect.arrayContaining(APP));
    expect(next.fetched.filter((u) => u.startsWith("/_next/static/"))).toEqual([]);
    expect(d.stores.get("wcw-shell-1.0.1-b").get("/app")).toBe(V2.get("/app"));
    expect(d.entries("wcw-shell-1.0.1-b")).toContain("/__wcw-app-ready");
  });

  it("a version still downloading the app as it takes over doesn't bring back the caches it removed", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    await d.release("1.0.1-b", V2, { windows: ["/"], activate: false });
    const next = d.worker("1.0.1-b");
    let go;
    next.holds.set("/icons/icon.svg", new Promise((r) => { go = r; }));
    const opened = next.message({ type: "APP_OPENED" });
    await new Promise((r) => setTimeout(r, 0));
    await next.activate(); // Update tapped mid-download
    go();
    expect(await opened).toBe(true);
    expect([...d.stores.keys()].sort()).toEqual(["wcw-shell-1.0.1-b", "wcw-static-1.0.1-b"]);
  });

  it("an update is never held up by the running version's download", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    const running = d.worker("1.0.0-a");
    running.holds.set("/app", new Promise(() => {})); // a download that never ends
    let busy = true;
    running.busy({ type: "APP_OPENED" }).then(() => { busy = false; });
    await new Promise((r) => setTimeout(r, 0));
    expect(busy).toBe(true);
    // Update tapped: the page tells the running version before the waiting one takes over
    await running.message({ type: "UPDATING" });
    await new Promise((r) => setTimeout(r, 0));
    expect(busy).toBe(false);
  });

  it("the waiting version is told directly too, and still answers its version", async () => {
    const d = device();
    await d.release("1.0.0-a", V1, { firstInstall: true, windows: ["/"] });
    await d.release("1.0.1-b", V2, { windows: ["/"], activate: false });
    const next = d.worker("1.0.1-b");
    expect(await next.message({ type: "APP_OPENED" })).toBe(true);
    expect(d.entries("wcw-shell-1.0.1-b")).toContain("/__wcw-app-ready");
    expect(await next.message({ type: "GET_VERSION" })).toBe("1.0.1-b");
    expect(await next.message({ type: "SOMETHING_ELSE" })).toBeUndefined();
  });
});
