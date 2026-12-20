"use client";
/**
 * App funnel milestones (WCW-158): a step name sent once per device, ever, to the
 * same aggregate counter as Free Together (day + step + number, nothing else).
 * The device keeps only which milestones it already reported.
 */
import { countStep } from "./togetherCount";

const KEY = "wcw-funnel";
export type Milestone = "first_plan";

export function noteOnce(step: Milestone): void {
  if (typeof window === "undefined") return;
  try {
    const done: string[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (done.includes(step)) return;
    localStorage.setItem(KEY, JSON.stringify([...done, step]));
  } catch {
    return;
  }
  countStep(step);
}

/** A first plan was made on this device (the tour waits for it, funnel brief 2026-12-19). */
export function firstPlanMade(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]).includes("first_plan");
  } catch {
    return false;
  }
}

const DAY_KEY = "wcw-funnel-day";
export type DailyStep = "today_open" | "overlap_shown" | "streak_view" | "streak_frozen";

/** A step counted at most once a day per device (roadmap A3: daily opens, overlaps seen). */
export function noteDaily(step: DailyStep, today: string): void {
  if (typeof window === "undefined") return;
  try {
    const seen: Record<string, string> = JSON.parse(localStorage.getItem(DAY_KEY) ?? "{}") ?? {};
    if (seen[step] === today) return;
    localStorage.setItem(DAY_KEY, JSON.stringify({ ...seen, [step]: today }));
  } catch {
    return;
  }
  countStep(step);
}
