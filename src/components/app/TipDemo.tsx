import type { TipDemo as Kind } from "@/lib/domain/tips";

/**
 * The gesture a tip is about, drawn small (WCW-106): a finger presses and the menu
 * comes up, a row slides aside, a typed line turns into a chip, a stroke fills a
 * run of days, a tapped day opens its bubble. Static artwork, no words (so nothing to translate), colours from
 * theme tokens. It loops quietly while the tip is open; with reduced motion it
 * holds its last frame (tips.css).
 */
export function TipDemo({ kind }: { kind: Kind }) {
  return (
    <svg className={`tip-demo is-${kind}`} viewBox="0 0 96 56" width="96" height="56" aria-hidden="true">
      {kind === "hold" && (
        <>
          <rect className="td-row" x="8" y="20" width="80" height="16" rx="5" />
          <rect className="td-line" x="15" y="26" width="34" height="4" rx="2" />
          <g className="td-menu">
            <rect className="td-card" x="46" y="34" width="42" height="20" rx="5" />
            <rect className="td-line" x="51" y="39" width="22" height="3" rx="1.5" />
            <rect className="td-line is-red" x="51" y="46" width="16" height="3" rx="1.5" />
          </g>
          <circle className="td-ring" cx="62" cy="28" r="9" pathLength="1" />
          <circle className="td-finger" cx="62" cy="28" r="6" />
        </>
      )}
      {kind === "swipe" && (
        <>
          <rect className="td-under is-red" x="8" y="18" width="80" height="20" rx="6" />
          <rect className="td-under is-accent" x="8" y="18" width="80" height="20" rx="6" />
          <g className="td-slide">
            <rect className="td-row" x="8" y="18" width="80" height="20" rx="6" />
            <rect className="td-line" x="15" y="26" width="38" height="4" rx="2" />
          </g>
          <circle className="td-finger" cx="70" cy="28" r="6" />
        </>
      )}
      {kind === "type" && (
        <>
          <rect className="td-row" x="8" y="10" width="80" height="18" rx="5" />
          <rect className="td-typed" x="14" y="17" width="44" height="4" rx="2" />
          <rect className="td-caret" x="60" y="14" width="1.6" height="10" rx=".8" />
          <rect className="td-chip" x="14" y="36" width="34" height="12" rx="6" />
          <rect className="td-chip is-second" x="52" y="36" width="24" height="12" rx="6" />
        </>
      )}
      {kind === "drag" && (
        <>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <rect className="td-day" x={8 + i * 17} y="18" width="14" height="20" rx="4" />
              <rect className="td-paint" x={8 + i * 17} y="18" width="14" height="20" rx="4" style={{ animationDelay: `${(0.16 + i * 0.41).toFixed(2)}s` }} />
            </g>
          ))}
          <circle className="td-finger" cx="15" cy="28" r="6" />
        </>
      )}
      {kind === "tap" && (
        <>
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} className="td-day" x={8 + i * 17} y="4" width="14" height="16" rx="4" />)}
          <rect className="td-mark" x="42" y="4" width="14" height="16" rx="4" />
          <g className="td-menu">
            <rect className="td-card" x="14" y="24" width="70" height="28" rx="6" />
            <rect className="td-line" x="20" y="31" width="26" height="6" rx="3" />
            <rect className="td-line" x="51" y="31" width="26" height="6" rx="3" />
            <rect className="td-line" x="20" y="41" width="26" height="6" rx="3" />
          </g>
          <circle className="td-finger" cx="49" cy="12" r="6" />
        </>
      )}
    </svg>
  );
}
