"use client";

import { useEffect, useRef, useState } from "react";
import "./rolling-number.css";

// Where a digit sits in its line differs by font (Figtree headings, Inter body),
// so each font is measured once: ascent, descent and digit height, in em.
const metrics = new Map<string, [number, number, number]>();
function measure(font: string, size: number): [number, number, number] {
  const known = metrics.get(font);
  if (known) return known;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [1, 0.22, 0.74];
  ctx.font = font;
  const m = ctx.measureText("0123456789");
  const got: [number, number, number] = [m.fontBoundingBoxAscent / size, m.fontBoundingBoxDescent / size, m.actualBoundingBoxAscent / size];
  // Before the web font arrives the canvas measures a fallback: don't keep that.
  if (got.every((n) => Number.isFinite(n) && n > 0) && document.fonts?.check(font)) metrics.set(font, got);
  return got;
}

/**
 * A money figure whose digits roll like an odometer when the value changes
 * while it is on screen (T-060 item A, WCW-113).
 *
 * The plain figure is in the DOM once, visually hidden, so screen readers,
 * copy and tests read it whole ("€61 a day", not "€ 6 1"). What you see is
 * an aria-hidden face: words as they are (a browser's own translation finds
 * them), and the figure drawn only from CSS generated content (empty alt
 * text), each digit a column over a 0-9 strip moved by transform only.
 * The column shows only the band from the digit's top to its baseline, so a
 * digit rolling in or out never shows over the cap height or under the line. Columns are keyed by their place
 * counted from the right, so the units stay the units when the figure grows.
 * Currency signs, separators and words never move. First paint never animates
 * (a transition has no "from" on mount). Reduced motion (OS or Settings) swaps.
 */
export function RollingNumber({ value, className }: { value: string; className?: string }) {
  // Runs of digits become columns; everything else stays as whole runs of text (kerning kept).
  const ref = useRef<HTMLSpanElement>(null);
  // The strip may move only right after the figure itself changed: a restyle for any other
  // reason (fonts, theme, a screen coming into view) must never look like a roll. The flag
  // is set while rendering, so it lands in the same DOM commit as the new digits: anything
  // that reads layout during that commit (a closing sheet) sees both at once.
  const [shown, setShown] = useState(value);
  const [old, setOld] = useState(value);
  const [rolling, setRolling] = useState(0);
  if (shown !== value) {
    setOld(shown);
    setShown(value);
    setRolling((n) => n + 1);
  }
  useEffect(() => {
    if (!rolling) return;
    const t = window.setTimeout(() => setRolling(0), 380 + 25 * 12 + 120);
    return () => window.clearTimeout(t);
  }, [rolling]);
  // Fit the slot to the font once, after paint: reading styles during a commit would settle
  // other figures' new digits before their roll is switched on.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let live = true;
    const fit = () => {
      if (!live) return;
      const cs = getComputedStyle(el);
      const [asc, desc, digit] = measure(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, parseFloat(cs.fontSize));
      el.style.setProperty("--roll-asc", String(asc));
      el.style.setProperty("--roll-desc", String(desc));
      el.style.setProperty("--roll-digit", String(digit));
    };
    fit();
    document.fonts?.ready.then(fit);
    return () => { live = false; };
  }, []);
  // Words around it may wrap ("Przekroczono o 915 €" on a small phone); the figure with its sign stays in one piece.
  const pieces = value.split(/([^ ]*\d[^ ]*)/); // words, figure, words…
  let place = 0;
  let fixed = 0;
  // New words around the figure ("a day" to "over") change the layout: start fresh, nothing rolls.
  const shape = value.replace(/\d+/g, "0");
  const was = old.replace(/\d+/g, "0") === shape ? (old.match(/\d/g) ?? []).reverse() : []; // the digit each place had: only those that turn blur as they go (WCW-255)
  const parts: React.ReactNode[] = [];
  for (let i = pieces.length - 1; i >= 0; i--) {
    if (!pieces[i]) continue;
    if (i % 2 === 0) { parts.unshift(<span key={i}>{pieces[i]}</span>); continue; }
    const figure: React.ReactNode[] = [];
    for (const run of (pieces[i].match(/\d|\D+/g) ?? []).reverse()) {
      figure.unshift(
        /\d/.test(run)
          ? <span key={`d${place}`} className="roll-col" data-c={run} data-turns={was[place] !== undefined && was[place] !== run ? "" : undefined} style={{ ["--d" as string]: run, ["--n" as string]: place++ }} />
          : <span key={`c${fixed++}`} className="roll-c" data-c={run} />,
      );
    }
    parts.unshift(<span key={i} className="roll-figure">{figure}</span>);
  }
  return (
    <span ref={ref} className={className ? `roll ${className}` : "roll"} data-rolling={rolling ? "" : undefined}>
      <span className="sr-only">{value}</span>
      <span key={shape} className="roll-face" aria-hidden>{parts}</span>
    </span>
  );
}
