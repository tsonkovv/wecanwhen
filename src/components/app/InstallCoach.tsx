"use client";
import { Text } from "@astryxdesign/core/Text";
import type { InstallPlatform } from "@/lib/domain/guide";
import { INSTALL_HOW } from "@/lib/guideContent";
import { useI18n } from "@/lib/i18n";

/** Safari's Share glyph: a square with an arrow out of the top. */
const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" />
  </svg>
);
const PlusSquare = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </svg>
);

/**
 * Home Screen install, drawn (WCW-131). iPhone has no install prompt, so the card
 * shows small drawings of what Safari will show, in order, and the step to do now
 * is lit in turn. Words come from INSTALL_HOW (already translated), so the drawing
 * never has to be read. InstallPointer shows where Safari's buttons are.
 * CSS only; reduced motion shows all three lit and still.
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
  const pictures = [
    <div key="bar" className="ic-bar" aria-hidden>
      <span className="ic-btn is-hot">⋯</span>
      <span className="ic-url">wecanwhen.app</span>
      <span className="ic-btn is-hot"><ShareGlyph /></span>
    </div>,
    <div key="menu" className="ic-menu" aria-hidden>
      <span className="ic-row is-faint" />
      <span className="ic-row is-hot"><PlusSquare />{tr("Add to Home Screen")}</span>
      <span className="ic-row is-faint" />
    </div>,
    <div key="add" className="ic-sheet" aria-hidden>
      <span className="ic-sheet-top"><img src="/icons/icon-192.png" alt="" width={18} height={18} /><b className="ic-add is-hot">{tr("Add")}</b></span>
      <span className="ic-toggle">{tr("Open as Web App")}<i /></span>
    </div>,
  ];
  return (
    <>
      <ol className="ic" aria-label={tr("How to add it")}>
        {lines.map((l, n) => (
          <li key={l} className="ic-step" style={{ "--i": n } as React.CSSProperties}>
            <span className="ic-n" aria-hidden>{n + 1}</span>
            {pictures[n]}
            <Text type="supporting" textWrap="pretty">{tr(l)}</Text>
          </li>
        ))}
      </ol>
      <Text type="supporting" color="secondary" textWrap="pretty">
        {tr("Open WeCanWhen from the Home Screen and sign in there. It asks for one emailed code the first time, even if you are signed in here.")}
      </Text>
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
