/* WeCanWhen service worker.
 * The app is local-first: private data lives in this device's storage, never
 * in HTML. Pages are public, prerendered shells, so they're cached here to let
 * the installed app open and work offline.
 *  - App shell pages: network-first, cached copy when offline.
 *  - Hashed static assets (/_next/static, /icons): cache-first.
 *  - Anything else (future API/auth responses): never cached.
 *
 * Updates: VERSION is stamped at build time by scripts/stamp-release.mjs with
 * "<release version>-<content hash>", so every release that changes any shipped
 * file produces a new worker and installed apps update in place (no reinstall).
 * An update downloads the pages and the files whose content changed; unchanged
 * hashed files are copied from the previous version's cache (WCW-095).
 * The worker only manages its own caches (wcw-*); it never touches on-device
 * data (the app's on-device store), so updates and rollbacks keep users' data.
 */
const VERSION = "0.7.1-389821aa686b9e2f";
const SHELL = `wcw-shell-${VERSION}`;
const STATIC = `wcw-static-${VERSION}`;
const APP_PAGES = ["/app", "/app/calendar", "/app/find-time", "/app/add", "/app/spaces", "/app/space", "/app/budget", "/app/reminders", "/app/you", "/app/settings", "/app/install", "/app/pro", "/app/notifications", "/", "/t", "/offline"];
const PAGE_PATHS = new Set(APP_PAGES);
/** How long a page navigation waits for the network before opening the cached copy. */
const SLOW_MS = 700;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      const assets = new Set(["/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"]);
      await Promise.all(
        APP_PAGES.map(async (u) => {
          try {
            const res = await fetch(new Request(u, { cache: "reload" }));
            if (!res.ok) return;
            await shell.put(u, res.clone());
            // Precache this release's scripts and styles so every page still works
            // offline right after an update, not only the pages visited since.
            for (const m of (await res.text()).matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) assets.add(m[0]);
          } catch {}
        }),
      );
      const statics = await caches.open(STATIC);
      // A file under /_next/static/ carries a hash of its content in its name, so a copy
      // this device already holds from an earlier version is the same file. Take it from
      // there instead of downloading it again: an update then costs only what changed
      // (WCW-095). Icons and the manifest keep their names, so they are always fetched fresh.
      const older = (await caches.keys()).filter((k) => k.startsWith("wcw-static-") && k !== STATIC);
      const held = async (a) => {
        if (!a.startsWith("/_next/static/")) return undefined;
        for (const k of older) {
          const hit = await (await caches.open(k)).match(a);
          if (hit && hit.ok) return hit;
        }
        return undefined;
      };
      // Scripts load parts of the app on demand (first-run setup, toasts, sync,
      // the Add sheet). Follow those references too, so they work offline as well.
      const done = new Set();
      let batch = [...assets];
      while (batch.length) {
        const found = [];
        await Promise.all(
          batch.map(async (a) => {
            done.add(a);
            try {
              const res = (await held(a)) || (await fetch(new Request(a, { cache: "reload" })));
              if (!res.ok) return;
              await statics.put(a, res.clone());
              if (!a.endsWith(".js")) return;
              for (const m of (await res.text()).matchAll(/["'](?:\/_next\/)?(static\/chunks\/[\w.-]+\.(?:js|css))["']/g)) {
                const u = `/_next/${m[1]}`;
                if (!done.has(u)) { done.add(u); found.push(u); }
              }
            } catch {}
          }),
        );
        batch = found;
      }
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
  // The page that asks came fresh from the network after a release, so it is this version already and
  // there is nothing to offer (WCW-231): this version takes over at once, and offline is the new one too.
  // Not with another window open: that one may still run the older version, and a takeover loads it again.
  if (event.data?.type === "TAKE_OVER") {
    const alone = self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => wins.length <= 1, () => false);
    event.waitUntil(alone.then((yes) => { event.ports[0]?.postMessage(yes); return yes ? self.skipWaiting() : undefined; }));
  }
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data?.type === "GET_VERSION") event.ports[0]?.postMessage(VERSION);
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
        const shell = await caches.open(SHELL);
        const cached = () => shell.match(path).then((hit) => hit || (path.startsWith("/app") ? shell.match("/app") : undefined));
        let saved = Promise.resolve();
        const network = fetch(req).then((res) => {
          if (res.ok && PAGE_PATHS.has(path)) saved = shell.put(path, res.clone()).catch(() => {});
          return res;
        });
        // Keep the worker alive until the fresh copy is stored, even when the cached one answered.
        event.waitUntil(network.then(() => saved, () => {}));
        // A Home Screen launch on a slow or sleepy connection waited for the network
        // with a blank screen (seconds; forever on a stalled one). Fresh pages still
        // win on a normal connection, but after SLOW_MS this release's own cached copy
        // of the page opens instead, and the network answer only refreshes the cache (WCW-108).
        const late = new Promise((r) => setTimeout(r, SLOW_MS)).then(async () => (PAGE_PATHS.has(path) ? cached() : undefined));
        try {
          return await Promise.race([network, late.then((hit) => hit || network)]);
        } catch {
          return (await cached()) || (await shell.match("/offline")) || Response.error();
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

/* Notifications (WCW-059). The server sends a small encrypted payload
 * { title, body, url, tag, types }; only links inside the app are opened.
 * WCW-203: a notification about one kind gets a "Turn these off" button (where the
 * phone shows buttons: Android, desktop) that opens the Notifications page and switches
 * that kind off in one tap, with Undo. */
const NOTIFY_TYPES = ["plans", "polls", "whos_in", "tasks", "groceries", "together", "reminders"];
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : "" }; }
  const url = typeof d.url === "string" && /^\/app(\/|\?|$)/.test(d.url) && !d.url.includes("//") ? d.url : "/app";
  const types = Array.isArray(d.types) ? d.types.filter((t) => NOTIFY_TYPES.includes(t)) : [];
  event.waitUntil(
    self.registration.showNotification(typeof d.title === "string" && d.title ? d.title : "WeCanWhen", {
      body: typeof d.body === "string" ? d.body : "",
      tag: typeof d.tag === "string" ? d.tag : "wcw",
      renotify: true,
      // A short double buzz on phones that can (Android); iPhone uses its own alert feel.
      vibrate: [60, 40, 60],
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      actions: types.length === 1 ? [{ action: "mute", title: "Turn these off" }] : [],
      data: { url, types },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const types = event.notification.data?.types || [];
  const mute = event.action === "mute" && types.length === 1 && NOTIFY_TYPES.includes(types[0]);
  const url = new URL(mute ? `/app/notifications?mute=${types[0]}` : event.notification.data?.url || "/app", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const app = wins.find((w) => new URL(w.url).origin === self.location.origin);
      if (app) {
        await app.focus();
        if ("navigate" in app) return app.navigate(url).catch(() => self.clients.openWindow(url));
        return;
      }
      return self.clients.openWindow(url);
    })(),
  );
});
