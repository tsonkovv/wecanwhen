/* WeCanWhen service worker.
 * The app is local-first: private data lives in this device's storage, never
 * in HTML. Pages are public, prerendered shells, so they're cached here to let
 * the installed app open and work offline.
 *  - App shell pages: network-first, cached copy when offline.
 *  - Hashed static assets (/_next/static, /icons): cache-first.
 *  - Anything else (future API/auth responses): never cached.
 *
 * What is cached ahead (WCW-225). A visit to a public page caches only the
 * offline page and the files it names, nearly all of them just loaded by that
 * visit. The app (every app page and the parts it loads on demand) is cached
 * once it has been opened on this device: the app says so when it opens
 * (APP_OPENED), and a worker that installs while an app page is open, or on a
 * device where an earlier version was told the app was opened, caches it while
 * installing. A version that takes over without all of the app carries the
 * earlier version's copy over from the device, never from the network, so a
 * takeover is quick and the app still opens offline.
 * Analytics files (posthog-js and its add-ons, listed in NEVER at build time)
 * are never cached ahead: only the page downloads them, after a Yes.
 *
 * Updates: VERSION is stamped at build time by scripts/stamp-release.mjs with
 * "<release version>-<content hash>", so every release that changes any shipped
 * file produces a new worker and installed apps update in place (no reinstall).
 * An update downloads the pages and the files whose content changed; unchanged
 * hashed files are copied from the previous version's cache (WCW-095).
 * The worker only manages its own caches (wcw-*); it never touches on-device
 * data (the app's on-device store), so updates and rollbacks keep users' data.
 */
const VERSION = "unstamped";
/** Analytics files by path, written in by scripts/stamp-release.mjs: never cached ahead (WCW-225). */
const NEVER = new Set([]);
const SHELL = `wcw-shell-${VERSION}`;
const STATIC = `wcw-static-${VERSION}`;
/** Cached by every visit: the page shown when a page can't be opened offline. */
const SITE_PAGES = ["/offline"];
/** Cached once the app has been opened on this device (WCW-225). */
const APP_PAGES = ["/app", "/app/calendar", "/app/find-time", "/app/add", "/app/spaces", "/app/space", "/app/budget", "/app/reminders", "/app/you", "/app/settings", "/app/install", "/app/pro", "/app/notifications", "/", "/t"];
const PAGE_PATHS = new Set([...APP_PAGES, ...SITE_PAGES]);
/** Put in this version's page cache once every file of the app is in its caches. */
const APP_READY = "/__wcw-app-ready";
/** Put in this version's page cache when it is told the app was opened, before it downloads anything. */
const APP_OPENED_MARK = "/__wcw-app-opened";
/** How long a page navigation waits for the network before opening the cached copy. */
const SLOW_MS = 700;

const isAppPath = (path) => path === "/app" || path.startsWith("/app/");

/** Caches of one kind ("shell" or "static") left by earlier versions. */
async function olderCaches(kind) {
  const mine = `wcw-${kind}-${VERSION}`;
  return (await caches.keys()).filter((k) => k.startsWith(`wcw-${kind}-`) && k !== mine);
}

/**
 * Whether the app has been opened on this device: a window is on an app page now
 * (the first visit went straight into the app, or an update came while it was open),
 * or an earlier version was told so or holds the app. Workers before WCW-225 cached
 * the app for every visitor, so a device that ran one keeps the app: it can't be told
 * apart from a device whose installed app is opened only offline.
 */
async function appOpened() {
  try {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (wins.some((w) => isAppPath(new URL(w.url).pathname))) return true;
  } catch {}
  for (const k of await olderCaches("shell")) {
    if ((await caches.match(APP_OPENED_MARK, { cacheName: k })) || (await caches.match("/app", { cacheName: k }))) return true;
  }
  return false;
}

/**
 * An earlier version's copy of a file, from caches of one kind ("shell" or "static"). Reads by name
 * without opening: opening a cache that a takeover has just deleted would create it again, empty.
 */
async function olderCopy(kind, url) {
  for (const k of await olderCaches(kind)) {
    const hit = await caches.match(url, { cacheName: k });
    if (hit && hit.ok) return hit;
  }
  return undefined;
}

/**
 * Caches pages and the files their HTML names; with `follow`, also the files those
 * scripts load on demand (first-run setup, toasts, sync, the Add sheet, languages),
 * so they work offline too. Resolves to true when every file is in this version's caches.
 * With `local`, nothing is downloaded: what this version lacks is copied from earlier
 * versions' caches on this device, and the result is never true.
 */
async function precache(pages, follow, local = false) {
  const shell = await caches.open(SHELL);
  const statics = await caches.open(STATIC);
  const assets = new Set(follow ? ["/icons/icon.svg", "/icons/icon-192.png", "/manifest.webmanifest"] : []);
  const skip = new Set(NEVER);
  let complete = true;
  await Promise.all(
    pages.map(async (u) => {
      try {
        let res;
        if (local) {
          res = await shell.match(u);
          if (!res) {
            res = await olderCopy("shell", u);
            if (res) await shell.put(u, res.clone());
          }
          complete = false;
          if (!res) return;
        } else {
          res = await fetch(new Request(u, { cache: "reload" }));
          if (!res.ok) {
            complete = false;
            return;
          }
          await shell.put(u, res.clone());
        }
        // Next writes a page's data as a row of scripts, cut by length and now and then in the middle of a file's name.
        // Put together again first: half a name was asked for, and the app never counted as complete (WCW-269).
        const html = (await res.text()).replace(/"\]\)<\/script><script[^>]*>self\.__next_f\.push\(\[1,"/g, "");
        // Only a browser without modules runs a noModule script, and no such browser runs this worker.
        for (const tag of html.match(/<script\b[^>]*>/gi) || []) {
          const src = /\bnomodule\b/i.test(tag) && /\bsrc="([^"]+)"/.exec(tag);
          if (src) skip.add(src[1]);
        }
        for (const m of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) assets.add(m[0]);
      } catch {
        complete = false;
      }
    }),
  );
  // A file under /_next/static/ carries a hash of its content in its name, so a copy
  // this version or an earlier one already holds is the same file: take it from there
  // instead of downloading it again, so an update costs only what changed (WCW-095).
  // Otherwise it is fetched through the browser's own cache, which has most of them
  // from the page just loaded (WCW-225). Icons and the manifest keep their names, so
  // they are always fetched fresh, except by a `local` run, which takes what it can get.
  const held = async (a) => (local || a.startsWith("/_next/static/") ? olderCopy("static", a) : undefined);
  const done = new Set();
  let batch = [...assets].filter((a) => !skip.has(a));
  while (batch.length) {
    const found = [];
    await Promise.all(
      batch.map(async (a) => {
        done.add(a);
        try {
          let res = await statics.match(a);
          if (!res || !res.ok) {
            res = (await held(a)) || (local ? undefined : await fetch(new Request(a, a.startsWith("/_next/static/") ? {} : { cache: "reload" })));
            if (!res || !res.ok) {
              complete = false;
              return;
            }
            await statics.put(a, res.clone());
          }
          if (!follow || !a.endsWith(".js")) return;
          for (const m of (await res.text()).matchAll(/["'](?:\/_next\/)?(static\/chunks\/[\w.-]+\.(?:js|css))["']/g)) {
            const u = `/_next/${m[1]}`;
            if (!done.has(u) && !skip.has(u)) {
              done.add(u);
              found.push(u);
            }
          }
        } catch {
          complete = false;
        }
      }),
    );
    batch = found;
  }
  return complete;
}

let caching = null;
/** Caches the whole app in this version's caches, once; a run that missed a file is repeated next time. */
function cacheApp() {
  if (!caching) {
    caching = (async () => {
      const shell = await caches.open(SHELL);
      if (await shell.match(APP_READY)) return true;
      // First note that the app was opened, so a version that installs during the download caches it too.
      await shell.put(APP_OPENED_MARK, new Response("")).catch(() => {});
      const complete = await precache(APP_PAGES, true);
      if (complete) await shell.put(APP_READY, new Response(VERSION));
      return complete;
    })().finally(() => {
      caching = null;
    });
  }
  return caching;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await precache(SITE_PAGES, false);
      if (await appOpened()) await cacheApp();
      // First install: activate immediately so the app works offline right away.
      if (!(await self.registration.active)) await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    // The app has been opened on this device, but this version doesn't hold all of it (it installed
    // before the app was first opened, or its own download was cut short): carry over the copy of the
    // version it replaces before deleting it, so the app still opens offline. Only from this device:
    // a takeover never waits for the network. The next opening of the app downloads this version's
    // own copy (WCW-225).
    (async () => {
      if (!(await (await caches.open(SHELL)).match(APP_READY)) && (await appOpened())) await precache(APP_PAGES, true, true);
    })()
      .catch(() => {})
      .then(() => caches.keys())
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

/**
 * Settles when the page asks the waiting version to take over (UPDATING). A takeover waits until
 * the running version has no work left, so from then on its download no longer holds it up.
 */
let stepAside;
const steppedAside = new Promise((r) => {
  stepAside = r;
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
  if (event.data?.type === "UPDATING") stepAside();
  if (event.data?.type === "GET_VERSION") event.ports[0]?.postMessage(VERSION);
  // The app was opened on this device (WCW-225): cache all of it for offline use, once per
  // version. With a port, answers whether every file is in the cache.
  if (event.data?.type === "APP_OPENED") {
    const done = cacheApp().then((ok) => event.ports?.[0]?.postMessage(ok), () => event.ports?.[0]?.postMessage(false));
    event.waitUntil?.(Promise.race([done, steppedAside]));
  }
});

/** A free-time link has an address per language and per kind of preview (WCW-263), all of them the page kept as /t. */
const TOGETHER = /^(?:\/(?:cs|pl|uk|bg))?\/t(?:\/(?:days|weekends|result))?$/;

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
        const cached = () => shell.match(path).then((hit) => hit || (path.startsWith("/app") ? shell.match("/app") : TOGETHER.test(path) ? shell.match("/t") : undefined));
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
        const late = new Promise((r) => setTimeout(r, SLOW_MS)).then(async () => (PAGE_PATHS.has(path) || TOGETHER.test(path) ? cached() : undefined));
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
