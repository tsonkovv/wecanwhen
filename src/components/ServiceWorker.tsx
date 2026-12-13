"use client";
import { useEffect, useState } from "react";

/**
 * Registers /sw.js in production and offers an explicit reload when a new
 * version is waiting (no silent swap mid-session).
 */
export function ServiceWorker() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        sw?.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) setWaiting(sw);
        });
      });
    });
  }, []);

  if (!waiting) return null;
  return (
    <div role="status" className="card" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--nav-h) + 24px)", zIndex: 20, display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
      <span>A new version of WeCanWhen is ready.</span>
      <button className="btn" onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}>Reload</button>
    </div>
  );
}
