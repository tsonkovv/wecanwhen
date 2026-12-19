"use client";
import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { InstallDemo } from "@/components/install/InstallDemo";
import { BRAND } from "@/lib/brand";
import type { InstallPlatform } from "@/lib/domain/guide";
import { INSTALL_HOW } from "@/lib/guideContent";
import { canPromptInstall, installPlatform, isStandalone, onInstallPromptChange, promptInstall } from "@/lib/installPrompt";
import { tr } from "@/lib/i18n";

type Kind = "none" | "prompt" | InstallPlatform;

/** What this device can do right now (Chrome's prompt can arrive after the first paint). */
function deviceKind(): Kind {
  if (isStandalone()) return "none";
  if (canPromptInstall()) return "prompt";
  return installPlatform();
}

/**
 * "Put it on your phone", shown only after the first bit of value (Plamen's site
 * brief 2026-12-19: install is never a blocker in the hero; one three-step list,
 * picked for the phone in hand, after the link is made). Closed by default:
 * - Chrome/Edge with the browser's prompt: one tap installs.
 * - iPhone Safari: the played three taps (the same drawn demo as the app's tour).
 * - iPhone in-app browsers, Android, computers: that platform's steps only.
 * Never shown in the installed app.
 */
export function InstallAfter() {
  const kind = useSyncExternalStore(onInstallPromptChange, deviceKind, () => "none" as Kind);
  const [done, setDone] = useState(false);
  // The steps are drawn only once opened: nothing plays or takes taps while it is closed.
  const [open, setOpen] = useState(false);
  if (kind === "none" || done) return null;
  return (
    <details className="ft-section ft-install" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <img src="/brand/icon.svg" alt="" width={36} height={36} />
        <span>
          <b>{tr("Put {brand} on your phone", { brand: BRAND.name })}</b>
          <small>{tr("It opens full screen, like any app. No app store.")}</small>
        </span>
        <Icon name="download" size={18} />
      </summary>
      {!open ? null : kind === "prompt" ? (
        <button type="button" className="btn block" onClick={async () => { if (await promptInstall()) setDone(true); }}>
          {tr("Install {brand}", { brand: BRAND.name })}
        </button>
      ) : kind === "ios" ? (
        <InstallDemo
          text={{
            steps: INSTALL_HOW.ios.map((l) => tr(l)) as [string, string, string],
            addToHome: tr("Add to Home Screen"),
            add: tr("Add"),
            webApp: tr("Open as Web App"),
            landed: tr("There it is. Open it from the Home Screen and sign in once with an emailed code."),
            again: tr("Play again"),
            stepLabel: (n) => tr("Step {n}", { n }),
            stage: tr("Show the next step"),
            list: tr("How to add it"),
          }}
        />
      ) : (
        <ol className="ft-install-steps" aria-label={tr("How to add it")}>
          {INSTALL_HOW[kind].map((l) => <li key={l}>{tr(l)}</li>)}
        </ol>
      )}
    </details>
  );
}
