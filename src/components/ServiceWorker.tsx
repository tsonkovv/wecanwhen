"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { askWorker, isThisRelease, serviceWorkerVersion } from "@/lib/diagnostics";
import type { InEveryLang, UpdateWords } from "@/components/rootWords";
import { usePageLang } from "@/lib/i18n";
import { keepAppOffline, keepInstalledAppOffline } from "@/lib/offlineApp";

const UPDATE_CHECK_MS = 60 * 60 * 1000;
let updateRequested = false;

/**
 * Registers /sw.js in production and offers an explicit reload when a new
 * version is waiting (no silent swap mid-session).
 *
 * After a release the first page usually comes fresh from the network, so it is
 * the new version already and What's new says so. It isn't asked to update: the
 * new worker takes over by itself, and nothing is loaded again (WCW-231).
 *
 * Installed apps can stay open for days, so besides the browser's own checks
 * we look for a new release whenever the app comes back to the foreground
 * (at most hourly). Updating swaps cached files only; data on the device is
 * untouched and the app does not need to be reinstalled.
 */
export function ServiceWorker({ words }: { words: InEveryLang<UpdateWords> }) {
  const lang = usePageLang(usePathname() ?? "");
  const w = words[lang];
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Only an update (not the very first install) should reload the page.
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    const onControllerChange = async () => {
      if (!hadController && !updateRequested) return;
      if (isThisRelease(await serviceWorkerVersion())) return setWaiting(null);
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    let reg: ServiceWorkerRegistration | undefined;
    let lastCheck = Date.now();
    const checkForUpdate = () => {
      if (!reg || document.visibilityState !== "visible" || Date.now() - lastCheck < UPDATE_CHECK_MS) return;
      lastCheck = Date.now();
      reg.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", checkForUpdate);
    // Installed from a public page (browser menu or prompt): keep the app for its first launch,
    // which may be offline (WCW-225).
    window.addEventListener("appinstalled", keepAppOffline);
    keepInstalledAppOffline();

    // The worker says no while another window is open, which may still run the older version: then the
    // update is offered as before.
    const offer = async (sw: ServiceWorker) => {
      if (isThisRelease(await serviceWorkerVersion(sw)) && (await askWorker(sw, "TAKE_OVER"))) return;
      setWaiting(sw);
    };
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((r) => {
        reg = r;
        if (r.waiting && navigator.serviceWorker.controller) offer(r.waiting);
        r.addEventListener("updatefound", () => {
          const sw = r.installing;
          sw?.addEventListener("statechange", () => {
            if (sw.state === "installed" && navigator.serviceWorker.controller) offer(sw);
          });
        });
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", checkForUpdate);
      window.removeEventListener("appinstalled", keepAppOffline);
    };
  }, []);

  if (!waiting) return null;
  const update = () => {
    updateRequested = true;
    // The running version may still be saving the app for offline use: a new version takes over only
    // once the running one has no work left, so it is told to stop holding the update up (WCW-225).
    navigator.serviceWorker.controller?.postMessage({ type: "UPDATING" });
    waiting.postMessage({ type: "SKIP_WAITING" });
  };
  return (
    <div role="status" lang={lang} className="card" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--nav-h) + 24px)", zIndex: 20, display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
      <span>{w.ready}</span>
      <button className="btn" onClick={update}>{w.update}</button>
    </div>
  );
}
