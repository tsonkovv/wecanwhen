import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, cpSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRelease } from "./check-release.mjs";
import { checkHistory, checkSql } from "./check-migrations.mjs";
import { compare, latest, nextVersion, sourceFromTagMessage } from "./release-meta.mjs";
import { analyticsChunks, stamp, stampLang } from "./stamp-release.mjs";

const SW = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const MANIFEST = { id: "/app", scope: "/", start_url: "/app?source=pwa", display: "standalone" };

function site(extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), "wcw-site-"));
  const files = {
    "index.html": "<title>WeCanWhen</title>", "app.html": "app", "404.html": "nf", "offline.html": "off",
    "manifest.webmanifest": JSON.stringify(MANIFEST), "sw.js": SW, ".htaccess": "Options -Indexes",
    "icons/icon-192.png": "x", "icons/icon-512.png": "x", "icons/icon-maskable-512.png": "x", "icons/apple-touch-icon.png": "x",
    "_next/static/chunks/a.js": "console.log(1)", ...extra,
  };
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  return dir;
}

describe("release versioning", () => {
  const tags = ["v0.2.0", "v0.3.0", "v0.3.1", "not-a-version"];
  it("finds the latest release and bumps it", () => {
    expect(latest(tags)).toBe("0.3.1");
    expect(nextVersion(tags, "patch")).toBe("0.3.2");
    expect(nextVersion(tags, "minor")).toBe("0.4.0");
    expect(nextVersion(tags, "major")).toBe("1.0.0");
    expect(nextVersion([], "patch")).toBe("0.1.0");
    expect(compare("0.10.0", "0.9.9")).toBeGreaterThan(0);
  });
  it("refuses to overwrite or go backwards", () => {
    expect(() => nextVersion(tags, "patch", "0.3.1")).toThrow(/already exists/);
    expect(() => nextVersion(tags, "patch", "0.3.0")).toThrow(/already exists/);
    expect(() => nextVersion(tags, "patch", "0.2.9")).toThrow(/newer/);
    expect(() => nextVersion(tags, "patch", "1.0")).toThrow(/not a version/);
    expect(nextVersion(tags, "patch", "v0.5.0")).toBe("0.5.0");
  });
  it("reads the source commit from old and new tag messages", () => {
    expect(sourceFromTagMessage("WeCanWhen 0.3.1 (main@56e07d0)")).toBe("56e07d0");
    expect(sourceFromTagMessage(`WeCanWhen 0.4.0 (main@abcdef1)\nsource: ${"a".repeat(40)}`)).toBe("a".repeat(40));
  });
});

describe("release stamp and guard", () => {
  it("writes the language into landings and guides that aren't English, and into nothing else (WCW-240)", () => {
    const page = '<!DOCTYPE html><html lang="en" class="x"><body>';
    const dir = site({ "cs.html": page, "bg.html": page, "cs/navody.html": page, "cs/navody/a.html": page, "cs/t.html": page, "guides/a.html": page, "cs.txt": page });
    expect(stampLang(dir)).toEqual(["bg.html", "cs.html", "cs/navody.html", "cs/navody/a.html"]);
    const lang = (rel) => /<html lang="(..)"/.exec(readFileSync(join(dir, rel), "utf8"))[1];
    expect(["bg.html", "cs.html", "cs/navody.html", "cs/navody/a.html"].map(lang)).toEqual(["bg", "cs", "cs", "cs"]);
    expect(["cs/t.html", "guides/a.html", "cs.txt"].map(lang)).toEqual(["en", "en", "en"]);
  });
  it("stamps the service worker from content, deterministically", () => {
    const a = site();
    const b = site();
    const ia = stamp(a, { version: "1.2.3", commit: "abc1234", builtAt: "t" });
    const ib = stamp(b, { version: "1.2.3", commit: "abc1234", builtAt: "t" });
    expect(ia.swVersion).toBe(ib.swVersion);
    expect(ia.swVersion).toMatch(/^1\.2\.3-[0-9a-f]{16}$/);
    expect(readFileSync(join(a, "sw.js"), "utf8")).toContain(`const VERSION = "${ia.swVersion}";`);
    expect(JSON.parse(readFileSync(join(a, "version.json"), "utf8")).version).toBe("1.2.3");
    expect(checkRelease(a).problems).toEqual([]);

    const c = site({ "_next/static/chunks/a.js": "console.log(2)" });
    expect(stamp(c, { version: "1.2.3", commit: "abc1234" }).swVersion).not.toBe(ia.swVersion);
  });

  it("rejects an unstamped build", () => {
    const d = site({ "version.json": JSON.stringify({ version: "1", swVersion: "x" }) });
    expect(checkRelease(d).problems.join()).toMatch(/not stamped/);
  });

  it("catches internal files, secrets and PWA identity changes", () => {
    const d = site({
      "docs/x.md": "secret plan", "supabase/migrations/1.sql": "select 1", ".git/config": "[core]",
      "app.js.map": "{}", "leak.js": `const k = "sk_live_${"a".repeat(20)}"`,
      "manifest.webmanifest": JSON.stringify({ ...MANIFEST, id: "/new" }),
    });
    stamp(d, { version: "1.0.0", commit: "x" });
    const p = checkRelease(d).problems.join("\n");
    for (const s of ["docs/x.md", "supabase/migrations", ".git/config", "app.js.map", "secret-like", "manifest id"]) expect(p).toContain(s);
  });

  it("lets Markdown copies into md/ and the one mcp.php, and reads them for secrets (WCW-264)", () => {
    const ok = site({ "md/index.markdown": "# Home", "md/cs/about.markdown": "# O nás", "md/index.json": "[]", "md/facts.json": "{}", "llms.txt": "# WeCanWhen", ".well-known/mcp/server-card.json": "{}", "mcp.php": "<?php" });
    stamp(ok, { version: "1.0.0", commit: "x" });
    expect(checkRelease(ok).problems).toEqual([]);

    const key = `sk_live_${"a".repeat(20)}`;
    const bad = site({ "about.markdown": "# About", "docs/plan.markdown": "plan", "md/notes.md": "notes", "md/x.php": "<?php", "md/leak.markdown": key, "mcp.php": `<?php // ${key}` });
    stamp(bad, { version: "1.0.0", commit: "x" });
    const p = checkRelease(bad).problems.join("\n");
    for (const s of ["unexpected file type: about.markdown", "docs/plan.markdown", "forbidden path in public build: md/notes.md", "unexpected file type: md/x.php", "in md/leak.markdown", "in mcp.php"]) expect(p).toContain(s);
  });

  it("copies of the real public/ assets pass when stamped", () => {
    const d = site();
    cpSync(new URL("../public/.htaccess", import.meta.url), join(d, ".htaccess"));
    stamp(d, { version: "0.0.0-dev", commit: "x" });
    expect(checkRelease(d).problems).toEqual([]);
  });
});

describe("analytics files the service worker never caches ahead (WCW-225)", () => {
  // How Turbopack writes posthog.ts's import(): a loader list in a chunk every page loads.
  const loader = (...names) => `a.v(b=>Promise.all([${names.map((n) => `"static/chunks/${n}"`).join(",")}].map(b=>a.l(b))).then(()=>b(1)))`;
  const MARK = "window.__PosthogExtensions__=window.__PosthogExtensions__||{}";

  it("lists them in sw.js, sorted, and only them", () => {
    const d = site({
      "_next/static/chunks/boot.js": loader("ph-core.js") + loader("ph-errors.js") + loader("lazy.js"),
      "_next/static/chunks/ph-core.js": `${MARK};var lib="posthog-js"`,
      "_next/static/chunks/ph-errors.js": MARK,
      "_next/static/chunks/lazy.js": "our own lazy screen",
      "index.html": '<title>WeCanWhen</title><script src="/_next/static/chunks/boot.js"></script>',
    });
    const info = stamp(d, { version: "1.2.3", commit: "x", requireAnalytics: true });
    expect(info.never).toEqual(["/_next/static/chunks/ph-core.js", "/_next/static/chunks/ph-errors.js"]);
    expect(readFileSync(join(d, "sw.js"), "utf8")).toContain(`const NEVER = new Set(${JSON.stringify(info.never)});`);
    expect(checkRelease(d).problems).toEqual([]);
  });

  it("a chunk loaded only together with an analytics one is analytics too", () => {
    const d = site({
      "_next/static/chunks/boot.js": loader("ph-core.js", "ph-part.js") + loader("shared.js") + loader("ph-errors.js", "shared.js"),
      "_next/static/chunks/ph-core.js": MARK,
      "_next/static/chunks/ph-part.js": "part two",
      "_next/static/chunks/ph-errors.js": MARK,
      "_next/static/chunks/shared.js": "also loaded by our own code",
    });
    expect(analyticsChunks(d)).toEqual(["/_next/static/chunks/ph-core.js", "/_next/static/chunks/ph-errors.js", "/_next/static/chunks/ph-part.js"]);
  });

  it("a chunk that analytics code loads is analytics too, whatever lists inside analytics chunks say", () => {
    // posthog-js in parts that load more parts: the list inside ph-core.js runs only after a Yes.
    const d = site({
      "_next/static/chunks/boot.js": loader("ph-core.js", "ph-shared.js"),
      "_next/static/chunks/ph-core.js": MARK + loader("ph-shared.js", "ph-lazy.js"),
      "_next/static/chunks/ph-shared.js": "shared part",
      "_next/static/chunks/ph-lazy.js": "lazy part",
    });
    expect(analyticsChunks(d)).toEqual(["/_next/static/chunks/ph-core.js", "/_next/static/chunks/ph-lazy.js", "/_next/static/chunks/ph-shared.js"]);
  });

  it("the sw.js version does not depend on the list: stamping again gives the same version", () => {
    const d = site({ "_next/static/chunks/ph.js": MARK, "_next/static/chunks/boot.js": loader("ph.js") });
    const first = stamp(d, { version: "1.2.3", commit: "x", builtAt: "t" });
    expect(readFileSync(join(d, "sw.js"), "utf8")).toContain('const NEVER = new Set(["/_next/static/chunks/ph.js"]);');
    expect(stamp(d, { version: "1.2.3", commit: "x", builtAt: "t" }).swVersion).toBe(first.swVersion);
  });

  it("stops the build when a page or a non-loader names one, or posthog-js changed", () => {
    const page = site({ "_next/static/chunks/ph.js": MARK, "index.html": '<script src="/_next/static/chunks/ph.js"></script>' });
    expect(() => stamp(page, { version: "1.2.3", commit: "x" })).toThrow(/index\.html names the analytics script/);
    const loose = site({ "_next/static/chunks/ph.js": MARK, "_next/static/chunks/boot.js": 'preload("static/chunks/ph.js")' });
    expect(() => analyticsChunks(loose)).toThrow(/outside a loader/);
    const renamed = site({ "_next/static/chunks/ph.js": 'var lib="posthog-js"' });
    expect(() => analyticsChunks(renamed)).toThrow(/posthog-js changed/);
    expect(() => stamp(site(), { version: "1.2.3", commit: "x", requireAnalytics: true })).toThrow(/no script has __PosthogExtensions__/);
    expect(analyticsChunks(site())).toEqual([]);
  });
});

describe("database migration guard", () => {
  const ok = "create table public.spaces (id uuid primary key);\nalter table public.spaces enable row level security;";
  it("accepts additive migrations with RLS", () => {
    expect(checkSql("20270101000000_spaces.sql", ok)).toEqual([]);
  });
  it("requires RLS on new tables", () => {
    expect(checkSql("x.sql", "create table spaces (id uuid);").join()).toMatch(/row level security/);
  });
  it("requires a founder decision for destructive changes", () => {
    const drop = "alter table public.spaces drop column name;";
    expect(checkSql("x.sql", drop.replace("drop column", "drop column")).join()).toMatch(/destructive/);
    expect(checkSql("x.sql", "-- destructive-approved: WCW-D99\n" + drop, "| WCW-D99 | ok |").join()).toBe("");
    expect(checkSql("x.sql", "-- destructive-approved: WCW-D98\n" + drop, "| WCW-D99 | ok |").join()).toMatch(/not in operations/);
    expect(checkSql("x.sql", "delete from public.spaces;").join()).toMatch(/destructive/);
    expect(checkSql("x.sql", "delete from public.spaces where id = '1';")).toEqual([]);
    expect(checkSql("x.sql", "truncate public.spaces;").join()).toMatch(/destructive/);
  });
  it("blocks secrets", () => {
    expect(checkSql("x.sql", "-- key sb_secret_abcdefghijklmnop").join()).toMatch(/secret/);
    expect(checkSql("x.sql", "-- eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.x").join()).toMatch(/secret/);
    expect(checkSql("x.sql", "alter role x password = 'hunter2';").join()).toMatch(/secret/);
  });
  it("allows granting to the service_role role (a role name, not a key)", () => {
    expect(checkSql("x.sql", "grant execute on function public.f() to service_role;").join()).not.toMatch(/secret/);
  });
  it("keeps released migrations append-only", () => {
    const base = new Map([["20270101000000_a.sql", "a"], ["20270102000000_b.sql", "b"]]);
    expect(checkHistory(base, new Map([...base, ["20270103000000_c.sql", "c"]]))).toEqual([]);
    expect(checkHistory(base, new Map([["20270101000000_a.sql", "a"]])).join()).toMatch(/deleted or renamed/);
    expect(checkHistory(base, new Map([["20270101000000_a.sql", "a2"], ["20270102000000_b.sql", "b"]])).join()).toMatch(/edited/);
    expect(checkHistory(base, new Map([...base, ["20261231000000_old.sql", "x"]])).join()).toMatch(/sort after/);
    expect(checkHistory(new Map(), new Map([["bad-name.sql", "x"]])).join()).toMatch(/name must be/);
  });
});
