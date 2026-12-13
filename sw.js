/* WeCanWhen service worker.
 * The app is local-first: private data lives in this device's storage, never
 * in HTML. Pages are public, prerendered shells, so they're cached here to let
 * the installed app open and work offline.
 *  - App shell pages: network-first, cached copy when offline.
 *  - Hashed static assets (/_next/static, /icons): cache-first.
 *  - Anything else (future API/auth responses): never cached.
 * Bump VERSION on every release that changes this file.
 */
const VERSION = "v3";
const SHELL = `wcw-shell-${VERSION}`;
const STATIC = `wcw-static-${VERSION}`;
const APP_PAGES = ["/app", "/app/calendar", "/app/find-time", "/app/add", "/app/spaces", "/app/space", "/app/you", "/app/install", "/app/pro", "/", "/offline"];
const PAGE_PATHS = new Set(APP_PAGES);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await Promise.all(APP_PAGES.map((u) => shell.add(new Request(u, { cache: "reload" })).catch(() => {})));
      await (await caches.open(STATIC)).addAll(["/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"]);
      // First install: activate immediately so the app works offline right away.
      if (!(await self.registration.active)) await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      // Also removes caches of the earlier static demos (wecanwhen-local-shell-v*, folkspan-local-shell-*)
      // that this worker replaces at the same URL on wecanwhen.app.
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => (k.startsWith("wcw-") && k !== SHELL && k !== STATIC) || k.startsWith("wecanwhen-local-shell-") || k.startsWith("folkspan-local-shell-"))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
});

const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    const path = url.pathname.replace(/\/$/, "") || "/";
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok && PAGE_PATHS.has(path)) (await caches.open(SHELL)).put(path, res.clone());
          return res;
        } catch {
          const shell = await caches.open(SHELL);
          return (
            (await shell.match(path)) ||
            (path.startsWith("/app") ? await shell.match("/app") : undefined) ||
            (await shell.match("/offline")) ||
            Response.error()
          );
        }
      })(),
    );
    return;
  }

  if (isStatic(url) || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(STATIC).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
