/**
 * Asks the service worker to keep all of the app for offline use (WCW-225). A visit to a
 * public page caches only the offline page; the app is cached once it has been opened or
 * installed on this device. Every version the device has (installing, waiting or running)
 * is told, so the one that takes over next already holds the app. Repeats are cheap: the
 * worker does it once per version.
 */
export function keepAppOffline(): void {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.ready
    .then((reg) => {
      for (const w of new Set([reg.installing, reg.waiting, reg.active])) w?.postMessage({ type: "APP_OPENED" });
    })
    .catch(() => {});
}
