"use client";
import type { CSSProperties } from "react";
import { Text } from "@astryxdesign/core/Text";
import type { Hue } from "@/components/app/BudgetChart";
import { tr } from "@/lib/i18n";
import { pressable } from "@/lib/press";
import { monthName, monthShort } from "./read";
import "./budget-page.css";

/**
 * Months side by side (WCW-223): a bar each, the plan as a dashed line across them. Day-to-day
 * money stands on the ground and the rent and bills on top of it in a paler tone: the part that
 * changes is the part you can compare. A bar is a button that opens its month; the open one
 * carries its amount. The month still going on is read out as "so far". With `isLimit` the line is
 * one to stay under, and what is above it stands out (WCW-227).
 */
export function MonthBars({ bars, shown, running, planMinor, isLimit = false, hue, fmt, onShow, label }: {
  bars: readonly { month: string; minor: number; fixedMinor?: number }[];
  shown: string;
  /** The month still going on. */
  running: string;
  planMinor: number;
  isLimit?: boolean;
  hue?: Hue | "other";
  fmt: (minor: number) => string;
  onShow: (month: string) => void;
  label: string;
}) {
  const top = Math.max(planMinor, ...bars.map((b) => b.minor), 1);
  return (
    <div className="month-bars" role="group" aria-label={label} data-hue={hue} style={{ "--n": bars.length, "--plan": planMinor / top } as CSSProperties}>
      {planMinor > 0 && <span className="month-bars-plan" aria-hidden />}
      {bars.map((b, i) => {
        const amount = b.month === running ? tr("{amount} so far", { amount: fmt(b.minor) }) : fmt(b.minor);
        return (
          <button key={b.month} type="button" {...pressable} className="month-bar" aria-pressed={b.month === shown} aria-label={`${monthName(b.month)}: ${amount}`} style={{ "--i": i, "--h": b.minor / top, "--flex": (b.minor - (b.fixedMinor ?? 0)) / top } as CSSProperties} onClick={() => onShow(b.month)}>
            <span className="month-bar-plot" aria-hidden>
              <span className="month-bar-fill is-fixed" />
              <span className="month-bar-fill" />
              {isLimit && planMinor > 0 && b.minor > planMinor && <span className="month-bar-fill is-above" />}
              {b.month === shown && <span className="month-bar-amount"><Text type="supporting" weight="semibold" hasTabularNumbers>{fmt(b.minor)}</Text></span>}
            </span>
            <Text type="supporting" weight={b.month === shown ? "semibold" : undefined} color={b.month === shown ? "primary" : "secondary"}>{monthShort(b.month)}</Text>
          </button>
        );
      })}
    </div>
  );
}
