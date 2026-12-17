"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { InstallDemo } from "@/components/install/InstallDemo";
import { canPromptInstall, installPlatform, isStandalone, onInstallPromptChange, promptInstall } from "@/lib/installPrompt";
import { useSiteT } from "@/components/landing/SiteLang";

type Kind = "none" | "prompt" | "ios" | "ios-inapp" | "other";

/** What this device can do right now (the browser's prompt can arrive after the first paint). */
function deviceKind(): Kind {
  if (isStandalone()) return "none";
  if (canPromptInstall()) return "prompt";
  const p = installPlatform();
  return p === "ios" || p === "ios-inapp" ? p : "other";
}

/**
 * "Put WeCanWhen on your phone" under the hero button (Plamen 2026-12-17: the
 * website must get visitors to install, with an "aha"). It does the right thing
 * for the phone in hand instead of explaining all of them:
 * - Chrome/Edge (Android, computers) with the browser's prompt: one tap installs.
 * - iPhone Safari: a sheet plays the three taps and an arrow points at Safari's
 *   real buttons at the bottom of the screen, so the next tap is obvious.
 * - iPhone in-app browsers (Instagram, Facebook ads): says to open Safari first.
 * - Anything else: jumps to the #install section.
 * Never shown in the installed app (StandaloneRedirect sends it to /app anyway).
 */
export function InstallNudge() {
  const { t } = useSiteT();
  const kind = useSyncExternalStore(onInstallPromptChange, deviceKind, () => "other" as Kind);
  const [open, setOpen] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);

  const close = useCallback(() => { setOpen(false); opener.current?.focus(); }, []);

  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (kind === "none") return null;

  const onClick = async (e: MouseEvent) => {
    if (kind === "other") return; // plain link to #install
    e.preventDefault();
    if (kind === "prompt") { await promptInstall(); return; }
    setOpen(true);
  };

  return (
    <>
      <a ref={opener} href="#install" className="lp-get" onClick={onClick} aria-haspopup={kind === "ios" || kind === "ios-inapp" ? "dialog" : undefined}>
        <span className="lp-get-icon" aria-hidden><img src="/icons/icon-192.png" alt="" width={28} height={28} /></span>
        <span className="lp-get-text">
          <b>{kind === "prompt" ? t("Install the app") : t("Put WeCanWhen on your phone")}</b>
          <small>{t("20 seconds, no app store")}</small>
        </span>
      </a>
      {open && createPortal(
        <div className="lp lp-get-layer" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div className="lp-get-sheet" role="dialog" aria-modal="true" aria-labelledby="lp-get-title">
            <h2 id="lp-get-title">{kind === "ios-inapp" ? t("Open this page in Safari first") : t("Three taps and it’s on your Home Screen")}</h2>
            {kind === "ios-inapp" ? (
              <p>{t("This browser can’t add apps to your Home Screen. Tap ⋯ or the share icon, choose Open in browser, then tap Put WeCanWhen on your phone again.")}</p>
            ) : (
              <InstallDemo
                text={{
                  steps: [
                    t("In Safari, tap ⋯ or Share (the square with an arrow)."),
                    t("Tap Share if needed, then Add to Home Screen."),
                    t("Keep Open as Web App on and tap Add."),
                  ],
                  addToHome: t("Add to Home Screen"),
                  add: t("Add"),
                  webApp: t("Open as Web App"),
                  landed: t("There it is, on your Home Screen. Open it from there."),
                  again: t("Play again"),
                  stepLabel: (n) => t("Step {n}", { n }),
                  stage: t("Show the next step"),
                  list: t("How to add it"),
                }}
              />
            )}
            <button ref={closeBtn} type="button" className="lp-btn lp-get-done" onClick={close}>{t("Got it, I’ll try")}</button>
          </div>
          {kind === "ios" && (
            <span className="lp-get-pointer" aria-hidden>
              <span>{t("Safari’s buttons are right down here")}</span>
              <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v15M6 13l6 6 6-6" /></svg>
            </span>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
