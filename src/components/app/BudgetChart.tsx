"use client";
/**
 * Charts for the monthly budget (WCW-082, redo WCW-087): a ring that shows the
 * month's budget split by category, and the colour each category keeps.
 * The ring is part-to-whole of one month with at most 8 parts, each named in
 * the rows beside it (never colour alone). Spent arcs fill the ring; before
 * anything is spent the plan shows as faint arcs, so the card has a shape
 * from day one. Arcs glide to new lengths while you type; reduced motion
 * (OS or app setting) stops that.
 */
import type { ReactNode } from "react";
import type { IconName } from "@/components/Icon";
import type { PresetId } from "@/lib/domain/budget";
import "./budget.css";

export type Hue = "blue" | "orange" | "aqua" | "yellow" | "magenta" | "green" | "violet" | "red";
const HUES: Hue[] = ["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red"];
export const PRESET_ICON: Record<PresetId, IconName> = { rent: "home", bills: "bolt", groceries: "cart", eating: "utensils", transport: "car", kids: "heart", fun: "star" };
const PRESET_HUE: Record<PresetId, Hue> = { rent: "blue", bills: "orange", groceries: "aqua", eating: "yellow", transport: "magenta", kids: "green", fun: "violet" };

/**
 * Colour per category that stays with the category, not its place: presets keep
 * theirs, your own lines take what's free (red first) in the order they were added.
 */
export function hues(cats: readonly { id: string; preset?: PresetId }[]): Map<string, Hue> {
  const out = new Map<string, Hue>();
  for (const c of cats) if (c.preset) out.set(c.id, PRESET_HUE[c.preset]);
  const free = ["red" as Hue, ...HUES.filter((h) => h !== "red")].filter((h) => ![...out.values()].includes(h));
  for (const c of cats) if (!out.has(c.id)) out.set(c.id, free.shift() ?? "red");
  return out;
}

export interface RingPart { id: string; minor: number; hue: Hue | "other" }

/**
 * size: outer diameter in px. scaleMinor: what a full ring means (the budget, or
 * what was spent when over). isPlan: faint arcs (the plan, nothing spent yet).
 */
export function BudgetRing({ parts, scaleMinor, size = 132, isPlan = false, isOver = false, label, children }: {
  parts: RingPart[];
  scaleMinor: number;
  size?: number;
  isPlan?: boolean;
  isOver?: boolean;
  label: string;
  children?: ReactNode;
}) {
  const stroke = size >= 120 ? 12 : 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = parts.filter((p) => p.minor > 0).length > 1 ? 2.5 : 0;
  const shown = parts.filter((p) => p.minor > 0);
  const lens = shown.map((p) => (c * p.minor) / (scaleMinor || 1));
  const arcs = shown.map((p, i) => ({ id: p.id, hue: p.hue, dash: Math.max(lens[i] - gap, 0.01), offset: lens.slice(0, i).reduce((a, b) => a + b, 0) }));
  return (
    <span className={`budget-ring${isPlan ? " is-plan" : ""}${isOver ? " is-over" : ""}`} style={{ inlineSize: size, blockSize: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <circle className="budget-ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} fill="none" />
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {arcs.map((a) => (
            <circle
              key={a.id}
              className="budget-ring-arc"
              data-hue={a.hue}
              cx={size / 2}
              cy={size / 2}
              r={r}
              strokeWidth={stroke}
              fill="none"
              strokeDasharray={`${a.dash} ${c}`}
              strokeDashoffset={-a.offset}
            />
          ))}
        </g>
      </svg>
      {children && <span className="budget-ring-centre">{children}</span>}
    </span>
  );
}

/** A small square of a category's colour, beside its name. */
export function Swatch({ hue }: { hue: Hue | "other" | undefined }) {
  return <span className="budget-swatch" data-hue={hue ?? "red"} aria-hidden />;
}
