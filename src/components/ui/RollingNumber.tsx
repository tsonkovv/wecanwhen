"use client";

import "./rolling-number.css";

/**
 * A money figure whose digits roll like an odometer when the value changes
 * while it is on screen (T-060 item A, WCW-113).
 *
 * The plain figure is in the DOM once, visually hidden, so screen readers,
 * copy and tests read it whole ("€61 a day", not "€ 6 1"). What you see is
 * an aria-hidden face drawn only from CSS generated content (empty alt
 * text): each digit is a column over a 0-9 strip moved by transform only. Columns are keyed by their place
 * counted from the right, so the units stay the units when the figure grows.
 * Currency signs, separators and words never move. First paint never animates
 * (a transition has no "from" on mount). Reduced motion (OS or Settings) swaps.
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  // Runs of digits become columns; everything else stays as whole runs of text (kerning kept).
  const runs = value.match(/\d|\D+/g) ?? [];
  let place = 0;
  let fixed = 0;
  const parts: React.ReactNode[] = [];
  for (let i = runs.length - 1; i >= 0; i--) {
    const run = runs[i];
    parts.unshift(
      /\d/.test(run)
        ? <span key={`d${place}`} className="roll-col" data-c={run} style={{ ["--d" as string]: run, ["--n" as string]: place++ }} />
        : <span key={`c${fixed++}`} className="roll-c" data-c={run} />,
    );
  }
  // New words around the figure ("a day" to "over") change the layout: start fresh.
  const shape = value.replace(/\d+/g, "0");
  return (
    <span className={className ? `roll ${className}` : "roll"}>
      <span className="sr-only">{value}</span>
      <span key={shape} className="roll-face" aria-hidden>{parts}</span>
    </span>
  );
}
