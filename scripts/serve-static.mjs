#!/usr/bin/env node
/**
 * Serves a static build the way public/.htaccess makes Apache on Hostinger
 * serve it: clean URLs (/app/calendar -> app/calendar.html), 404.html for
 * unknown paths, dotfiles denied, the Markdown copies for AI agents (WCW-264), and
 * the same cache headers. Used by the e2e tests and local smoke tests; not used in
 * production. scripts/htaccess.test.mjs asks it and a real Apache the same questions.
 * Usage: node scripts/serve-static.mjs out [port]
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
  ".markdown": "text/markdown; charset=utf-8",
};

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

const LINK = '</llms.txt>; rel="describedby"; type="text/plain"';
const LINK_HOME = `${LINK}, </index.md>; rel="alternate"; type="text/markdown"`;

/** The same four questions as the RewriteConds in public/.htaccess: is text/markdown asked for, and not behind text/html? */
export const wantsMarkdown = (accept = "") =>
  /text\/markdown/i.test(accept) &&
  !/text\/markdown\s*;\s*q=0(\.0*)?\s*(,|$)/i.test(accept) &&
  !/text\/html\s*(;\s*q=1[^,]*)?,.*text\/markdown/i.test(accept) &&
  !/text\/markdown\s*;\s*q=0.*,\s*text\/html\s*(;\s*q=1[^,]*)?(,|$)/i.test(accept);

/** `delay` (tests only): path -> milliseconds to hold the answer back, to stand in for a slow network. */
export function startServer(root, port = 0, { delay } = {}) {
  root = resolve(root);
  const isFile = (p) => existsSync(p) && statSync(p).isFile();
  const handle = (req, res) => {
    const url = new URL(req.url, "http://x");
    let path;
    try {
      path = decodeURIComponent(url.pathname);
    } catch {
      path = "/";
    }
    const send = (status, file, extra = {}) => {
      const name = file.split("/").pop();
      const headers = { ...SECURITY, "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream", ...extra };
      if (name === "sw.js") Object.assign(headers, { "Cache-Control": "no-cache, no-store, must-revalidate", "Service-Worker-Allowed": "/" });
      else if (/\.(html|txt|webmanifest)$/.test(name) || name === "version.json") headers["Cache-Control"] = "no-cache";
      else if (path.startsWith("/_next/static/")) headers["Cache-Control"] = "public, max-age=31536000, immutable";
      else if (name.endsWith(".markdown")) headers["Cache-Control"] = "no-store";
      else if (/^(server-card|facts)\.json$/.test(name)) Object.assign(headers, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "public, max-age=3600" });
      if (/\.(html|markdown)$/.test(name)) headers.Vary = "Accept";
      if (name.endsWith(".html") && status === 200) headers.Link = name === "index.html" ? LINK_HOME : LINK;
      res.writeHead(status, headers);
      res.end(req.method === "HEAD" ? undefined : readFileSync(file));
    };
    // Dotfiles and dot-directories (.htaccess, .git, …) are never served.
    if (/(^|\/)\.(?!well-known\/)/.test(path)) {
      res.writeHead(403, SECURITY);
      return res.end("Forbidden");
    }
    const target = normalize(join(root, path));
    if (!target.startsWith(root)) {
      res.writeHead(403, SECURITY);
      return res.end("Forbidden");
    }
    // Same as public/.htaccess: legal pages are English only, /cs/terms etc. redirect to them.
    const legal = path.match(/^\/(cs|pl|uk|bg)\/(terms|privacy)\/?$/);
    if (legal) {
      res.writeHead(302, { ...SECURITY, Location: `/${legal[2]}` });
      return res.end();
    }
    // Markdown copies (WCW-264): /about.md, and the page's own address when text/markdown is asked for.
    const copy = (page) => join(root, "md", `${page}.markdown`);
    if (/\.md$/i.test(path)) {
      const file = copy(path.slice(1, -3));
      if (isFile(file)) return send(200, file);
      res.writeHead(403, SECURITY);
      return res.end("Forbidden");
    }
    if (wantsMarkdown(req.headers.accept)) {
      const file = copy(path.replace(/^\/|\/$/g, "") || "index");
      if (isFile(file)) return send(200, file);
    }
    if (path === "/" || path === "") return send(200, join(root, "index.html"));
    if (isFile(target)) return send(200, target);
    const clean = target.replace(/\/$/, "") + ".html";
    if (isFile(clean)) return send(200, clean);
    return send(404, join(root, "404.html"));
  };
  const server = createServer((req, res) => {
    const ms = delay?.(new URL(req.url, "http://x").pathname) || 0;
    if (!ms) return handle(req, res);
    // A held-back answer may fall due after the test has closed the server and removed its files.
    setTimeout(() => (server.listening && !res.destroyed ? handle(req, res) : res.destroy()), ms);
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startServer(process.argv[2] ?? "out", Number(process.argv[3] ?? 3000));
  console.log(`serving ${process.argv[2] ?? "out"} at ${url}`);
}
