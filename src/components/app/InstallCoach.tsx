"use client";
import { Text } from "@astryxdesign/core/Text";
import type { InstallPlatform } from "@/lib/domain/guide";
import { INSTALL_HOW } from "@/lib/guideContent";
import { InstallDemo } from "@/components/install/InstallDemo";
import { useI18n } from "@/lib/i18n";

/**
 * Home Screen install in the tour (WCW-131). iPhone has no install prompt, so the
 * card plays it: the same drawn Safari demo as the website (InstallDemo), with the
 * step words from INSTALL_HOW. Android and computers keep the short list (their
 * browsers offer an Install button where they can). InstallPointer shows where
 * Safari's buttons are.
 */
export function InstallCoach({ platform }: { platform: InstallPlatform }) {
  const { tr } = useI18n();
  const lines = INSTALL_HOW[platform];
  if (platform !== "ios") {
    return (
      <ol className="guide-how" aria-label={tr("How to add it")}>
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
