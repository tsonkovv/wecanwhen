"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/Icon";
import { InstallCoach } from "@/components/app/InstallCoach";
import { BRAND } from "@/lib/brand";
import { canInstallHere, type InstallBrowser } from "@/lib/domain/install";
import { browserHere } from "@/lib/installAha";
import { canPromptInstall, isStandalone, onInstallPromptChange, promptInstall } from "@/lib/installPrompt";
import { countFunnelStep } from "@/lib/togetherCount";
import { tr } from "@/lib/i18n";

type Kind = "none" | "prompt" | InstallBrowser;

/** What this device can do right now (Chrome's prompt can arrive after the first paint). */
function deviceKind(): Kind {
  if (isStandalone()) return "none";
  if (canPromptInstall()) return "prompt";
  const b = browserHere();
  return canInstallHere(b, false) ? b : "none";
}

/**
 * "Put it on your phone" on the Free Together result, shown only once there is an overlap
 * to come back to (WCW-205, Muse queue item 14: never before value). Closed by default:
 * - Chrome/Edge with the browser's prompt: one tap installs.
 * - iPhone Safari: the played three taps (the same drawn demo as the app).
 * - Every other browser: that browser's own steps (no Safari steps in Chrome).
 * Never shown in the installed app.
 */
export function InstallAfter() {
  const kind = useSyncExternalStore(onInstallPromptChange, deviceKind, () => "none" as Kind);
  const [done, setDone] = useState(false);
  // The steps are drawn only once opened: nothing plays or takes taps while it is closed.
  const [open, setOpen] = useState(false);
  const shown = kind !== "none" && !done;
  useEffect(() => {
    if (shown) countFunnelStep("install_offer_shown");
  }, [shown]);
  if (!shown) return null;
  return (
    <details className="ft-section ft-install" data-testid="install-after" onToggle={(e) => { const o = e.currentTarget.open; setOpen(o); if (o) countFunnelStep("install_offer_tap"); }}>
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
      ) : (
        <InstallCoach browser={kind} className="ft-install-steps" />
      )}
    </details>
  );
}
