#!/usr/bin/env node
/**
 * Serves a static build the way public/.htaccess makes Apache on Hostinger
 * serve it: clean URLs (/app/calendar -> app/calendar.html), 404.html for
 * unknown paths, dotfiles denied, and the same cache headers. Used by the e2e
 * tests and local smoke tests; not used in production.
 * Usage: node scripts/serve-static.mjs out [port]
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".js": "application/javascript", ".mjs": "application/javascript",
  ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff",
};

const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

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
      else if (/\.(html|webmanifest)$/.test(name) || name === "version.json" || name === "RELEASE.txt") headers["Cache-Control"] = "no-cache";
      else if (path.startsWith("/_next/static/")) headers["Cache-Control"] = "public, max-age=31536000, immutable";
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
