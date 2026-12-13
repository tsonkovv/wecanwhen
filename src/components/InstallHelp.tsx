"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "ios" | "android" | "desktop";

/**
 * iOS has no install prompt: show the real Safari steps. Elsewhere use the
 * browser's beforeinstallprompt only when it actually fires. No fake prompt.
 */
const noop = () => () => {};
function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return ios ? "ios" : /Android/.test(ua) ? "android" : "desktop";
}
function detectStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function InstallHelp() {
  const platform = useSyncExternalStore(noop, detectPlatform, () => "desktop" as Platform);
  const standalone = useSyncExternalStore(noop, detectStandalone, () => false);
  const [bip, setBip] = useState<BIPEvent | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);

  useEffect(() => {
    const onBip = (e: Event) => {
      e.preventDefault();
      setBip(e as BIPEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (standalone) return <p className="card">WeCanWhen is installed and running as an app on this device.</p>;

  return (
    <div className="stack">
      {platform === "ios" ? (
        <ol className="card stack" style={{ margin: 0, paddingLeft: 36 }}>
          <li>Open this page in <strong>Safari</strong>.</li>
          <li>Tap <strong>Share</strong> (square with an arrow).</li>
          <li>Choose <strong>Add to Home Screen</strong>.</li>
          <li>Keep <strong>Open as Web App</strong> on, then tap <strong>Add</strong>.</li>
        </ol>
      ) : bip ? (
        <button
          className="btn block"
          onClick={async () => {
            await bip.prompt();
            const c = await bip.userChoice;
            setOutcome(c.outcome === "accepted" ? "Installed. Open WeCanWhen from your home screen." : "No problem, it works in the browser too.");
            setBip(null);
          }}
        >
          Install WeCanWhen
        </button>
      ) : (
        <p className="card">
          {platform === "android"
            ? "In Chrome, open the ⋮ menu and choose Install app (or Add to Home screen)."
            : "In Chrome or Edge, use the install icon in the address bar. Other browsers: keep using it in a tab."}
        </p>
      )}
      {outcome && <p role="status">{outcome}</p>}
      <p className="caption">Installing is optional. Invites, polls and RSVPs work in any browser.</p>
    </div>
  );
}
