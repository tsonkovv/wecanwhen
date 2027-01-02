import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { legalNoIndex } from "../src/lib/legal";
import { startServer } from "./serve-static.mjs";

/**
 * public/.htaccess in a real Apache (WCW-264): the live site's addresses depend on it and nothing else
 * ran it before a release. The local test server (serve-static.mjs) must give the same answers.
 * The live host is LiteSpeed, which reads the same file; scripts/smoke.mjs checks it after a release.
 */
const APACHE = "/usr/sbin/apache2";
const MODULES = "/usr/lib/apache2/modules";

const SITE = {
  "index.html": "HOME page", "about.html": "ABOUT page", "cs.html": "CS page", "cs/about.html": "CS ABOUT page", "app.html": "APP page",
  "app/calendar.html": "CALENDAR page", "terms.html": "TERMS page", "404.html": "NOT FOUND page", "index.txt": "rsc", "llms.txt": "# WeCanWhen",
  "sw.js": "self", "version.json": "{}", "mcp.php": "MCP server", "robots.txt": "robots", "_next/static/chunks/a.js": "a",
  "md/index.markdown": "HOME markdown", "md/about.markdown": "ABOUT markdown", "md/cs.markdown": "CS markdown", "md/cs/about.markdown": "CS ABOUT markdown", "md/terms.markdown": "TERMS markdown",
  "guides/2-2-3.html": "GUIDE page", "md/guides/2-2-3.markdown": "GUIDE markdown",
  "md/facts.json": "{}", ".well-known/mcp/server-card.json": "{}",
  // None of these belong on the host; if one ever gets there, it stays closed.
  "CLAUDE.md": "secret", "docs/notes.md": "secret", ".git/config": "secret", ".env": "secret", "app.js.map": "secret",
};

const root = mkdtempSync(join(tmpdir(), "wcw-htaccess-"));
const site = join(root, "site");
chmodSync(root, 0o755);
for (const [rel, body] of Object.entries(SITE)) {
  mkdirSync(dirname(join(site, rel)), { recursive: true });
  writeFileSync(join(site, rel), body);
}
cpSync(new URL("../public/.htaccess", import.meta.url), join(site, ".htaccess"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const freePort = () => new Promise((ok) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function startApache() {
  const port = await freePort();
  const builtIn = spawnSync(APACHE, ["-l"], { encoding: "utf8" }).stdout;
  const load = ["mpm_event", "unixd", "authz_core", "dir", "mime", "headers", "rewrite"].filter((m) => !builtIn.includes(`mod_${m}.c`) && existsSync(`${MODULES}/mod_${m}.so`));
  writeFileSync(join(root, "apache.conf"), [
    `ServerRoot "${root}"`, `PidFile "${root}/apache.pid"`, `ErrorLog "${root}/error.log"`, `DefaultRuntimeDir "${root}"`,
    `Listen 127.0.0.1:${port}`, "ServerName localhost",
    ...load.map((m) => `LoadModule ${m}_module ${MODULES}/mod_${m}.so`),
    ...(process.getuid() === 0 ? ["User www-data", "Group www-data"] : []),
    "TypesConfig /etc/mime.types", `DocumentRoot "${site}"`,
    `<Directory "${site}">`, "AllowOverride All", "Options FollowSymLinks", "Require all granted", "</Directory>",
  ].join("\n"));
  const child = spawn(APACHE, ["-f", join(root, "apache.conf"), "-DFOREGROUND"], { stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  child.stderr.on("data", (d) => (said += d));
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`apache2 stopped: ${said}${existsSync(join(root, "error.log")) ? readFileSync(join(root, "error.log"), "utf8") : ""}`);
    if (await ask(port, "/robots.txt").catch(() => null)) return { port, stop: () => new Promise((ok) => { child.once("exit", ok); child.kill("SIGTERM"); }) };
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`apache2 did not answer: ${said}`);
}

function ask(port, path, headers = {}) {
  return new Promise((ok, no) => {
    const req = request({ port, host: "127.0.0.1", path, headers: { "X-Forwarded-Proto": "https", ...headers } }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => ok({ status: res.statusCode, body, h: res.headers }));
    });
    req.on("error", no).end();
  });
}

const LLMS = '</llms.txt>; rel="describedby"; type="text/plain"';

describe.each([
  ["Apache with public/.htaccess", existsSync(APACHE), startApache],
  ["serve-static.mjs", true, async () => { const { server, url } = await startServer(site); return { port: Number(new URL(url).port), stop: () => new Promise((ok) => server.close(ok)) }; }],
])("%s", (name, here, start) => {
  const real = name.startsWith("Apache");
  describe.skipIf(!here)("serves", () => {
    let on;
    const get = (path, headers) => ask(on.port, path, headers);
    beforeAll(async () => { on = await start(); }, 15_000);
    afterAll(() => on?.stop());

    it("the pages at their clean addresses, as before", async () => {
      for (const [path, body] of [["/", "HOME page"], ["/about", "ABOUT page"], ["/about/", "ABOUT page"], ["/cs", "CS page"], ["/cs/about", "CS ABOUT page"], ["/app/calendar", "CALENDAR page"], ["/app/calendar?x=1", "CALENDAR page"]]) {
        const res = await get(path, { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8" });
        expect([path, res.status, res.body]).toEqual([path, 200, body]);
        expect(res.h["content-type"]).toMatch(/^text\/html/);
        expect(res.h["cache-control"]).toBe("no-cache");
        expect(res.h.vary).toMatch(/Accept/);
      }
      expect((await get("/about")).body).toBe("ABOUT page");
      expect((await get("/about", { Accept: "*/*" })).body).toBe("ABOUT page");
      const gone = await get("/nothing-here");
      expect([gone.status, gone.body]).toEqual([404, "NOT FOUND page"]);
      const legal = await get("/cs/terms");
      expect(legal.status).toBe(302);
      expect(legal.h.location).toMatch(/\/terms$/);
    });

    it("the Markdown copy at <page>.md, kept by no cache", async () => {
      for (const [path, body] of [["/index.md", "HOME markdown"], ["/about.md", "ABOUT markdown"], ["/cs.md", "CS markdown"], ["/cs/about.md", "CS ABOUT markdown"], ["/guides/2-2-3.md", "GUIDE markdown"]]) {
        const res = await get(path);
        expect([path, res.status, res.body]).toEqual([path, 200, body]);
        expect(res.h["content-type"]).toBe("text/markdown; charset=utf-8");
        expect(res.h["cache-control"]).toBe("no-store");
        expect(res.h.vary).toMatch(/Accept/);
        expect(res.h["x-content-type-options"]).toBe("nosniff");
      }
    });

    it("the Markdown at the page's own address when text/markdown is asked for first", async () => {
      const wants = ["text/markdown", "text/markdown, text/html", "text/markdown, text/html;q=0.9, */*;q=0.8", "text/markdown, */*", "text/html;q=0.8, text/markdown", "Text/Markdown;q=1.0", "text/plain, text/markdown;q=0.5", "text/markdown;q=0.9, text/html;q=0.5"];
      const not = ["text/html, text/markdown", "text/html;q=1, text/markdown", "text/html, text/markdown;q=0.9", "text/markdown;q=0.9, text/html", "text/markdown;q=0.9, text/html;q=1.0, */*;q=0.1", "text/markdown;q=0", "text/markdown; q=0.000, */*", "text/plain"];
      for (const Accept of wants) for (const [path, body] of [["/", "HOME markdown"], ["/about", "ABOUT markdown"], ["/about/", "ABOUT markdown"], ["/cs/about", "CS ABOUT markdown"]]) expect([Accept, path, (await get(path, { Accept })).body]).toEqual([Accept, path, body]);
      for (const Accept of not) for (const [path, body] of [["/", "HOME page"], ["/about", "ABOUT page"]]) expect([Accept, path, (await get(path, { Accept })).body]).toEqual([Accept, path, body]);
      // No Markdown copy: the page or the file, whatever is asked for.
      const Accept = "text/markdown";
      expect((await get("/app/calendar", { Accept })).body).toBe("CALENDAR page");
      expect((await get("/llms.txt", { Accept })).body).toBe("# WeCanWhen");
      expect((await get("/cs/terms", { Accept })).status).toBe(302);
      expect((await get("/nothing-here", { Accept })).status).toBe(404);
    });

    it("a Link header to llms.txt on every page, and to the Markdown on the home page", async () => {
      expect((await get("/")).h.link).toBe(`${LLMS}, </index.md>; rel="alternate"; type="text/markdown"`);
      expect((await get("/about")).h.link).toBe(LLMS);
      expect((await get("/app/calendar")).h.link).toBe(LLMS);
      expect((await get("/llms.txt")).h.link).toBeUndefined();
    });

    it("docs, dotfiles and maps to nobody", async () => {
      for (const path of ["/CLAUDE.md", "/RELEASE-STATUS.md", "/docs/notes.md", "/nothing.md", "/app/calendar.md", "/.git/config", "/.env", "/.htaccess", ...(real ? ["/app.js.map"] : [])]) {
        for (const headers of [{}, { Accept: "text/markdown" }]) {
          const res = await get(path, headers);
          expect([path, [403, 404].includes(res.status)]).toEqual([path, true]);
          expect(res.body).not.toContain("secret");
        }
      }
    });

    it("the service worker and the hashed files with their old cache rules", async () => {
      const sw = await get("/sw.js");
      expect(sw.h["cache-control"]).toBe("no-cache, no-store, must-revalidate");
      expect(sw.h["service-worker-allowed"]).toBe("/");
      expect(sw.h["content-type"]).toMatch(/javascript/);
      expect((await get("/_next/static/chunks/a.js")).h["cache-control"]).toBe("public, max-age=31536000, immutable");
      expect((await get("/version.json")).h["cache-control"]).toBe("no-cache");
      expect((await get("/llms.txt")).h["content-type"]).toMatch(/^text\/plain/);
    });

    it("the public facts and the server's card to any site", async () => {
      for (const path of ["/md/facts.json", "/.well-known/mcp/server-card.json"]) {
        const res = await get(path);
        expect([path, res.status, res.h["access-control-allow-origin"], res.h["cache-control"]]).toEqual([path, 200, "*", "public, max-age=3600"]);
        expect(res.h["content-type"]).toMatch(/^application\/json/);
      }
    });

    it.skipIf(!real)("privacy and terms stay out of search engines as Markdown as long as their pages do", async () => {
      const robots = async (path, headers) => (await get(path, headers)).h["x-robots-tag"];
      const same = legalNoIndex ? "noindex, follow" : undefined;
      expect([await robots("/terms.md"), await robots("/terms", { Accept: "text/markdown" }), await robots("/about.md"), await robots("/terms")]).toEqual([same, same, undefined, undefined]);
    });

    it.skipIf(!real)("/mcp, and the redirects to https://wecanwhen.app", async () => {
      expect((await get("/mcp")).body).toBe("MCP server");
      expect((await get("/mcp/", { Accept: "application/json, text/event-stream" })).body).toBe("MCP server");
      const www = await get("/about.md", { Host: "www.wecanwhen.app" });
      expect([www.status, www.h.location]).toEqual([301, "https://wecanwhen.app/about.md"]);
      const http = await get("/about", { Host: "wecanwhen.app", "X-Forwarded-Proto": "http" });
      expect([http.status, http.h.location]).toEqual([301, "https://wecanwhen.app/about"]);
    });
  });
});
