"use client";
import { Text } from "@astryxdesign/core/Text";
import type { InstallBrowser } from "@/lib/domain/install";
import { INSTALL_STEPS } from "@/lib/guideContent";
import { InstallDemo } from "@/components/install/InstallDemo";
import { useI18n } from "@/lib/i18n";

/**
 * Home Screen install steps (WCW-131, WCW-205). iPhone Safari has no install prompt, so
 * it is played: the same drawn Safari demo as the website (InstallDemo). Every other
 * browser gets its own short list from INSTALL_STEPS, so Safari's steps never show in
 * Chrome and the other way round. InstallPointer shows where Safari's buttons are.
 * Used by the tour (when INSTALL_AFTER_AHA is off), Today's install card and /t.
 */
export function InstallCoach({ browser, className = "guide-how" }: { browser: InstallBrowser; className?: string }) {
  const { tr } = useI18n();
  const lines = INSTALL_STEPS[browser];
  if (browser !== "ios-safari") {
    return (
      <ol className={className} aria-label={tr("How to add it")}>
        {lines.map((l) => <li key={l}><Text>{tr(l)}</Text></li>)}
      </ol>
    );
  }
  const steps = lines.map((l) => tr(l)) as [string, string, string];
  return (
    <>
      <InstallDemo
        text={{
          steps,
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
    </>
  );
}

/** Below the card, at the screen's bottom edge: where Safari's buttons are. Outside the card, which is its own fixed frame. */
export function InstallPointer() {
  const { tr } = useI18n();
  return (
    <span className="ic-pointer" aria-hidden>
      <span className="ic-pointer-label">{tr("Safari’s buttons are down here")}</span>
      <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v15M6 13l6 6 6-6" /></svg>
    </span>
  );
}
