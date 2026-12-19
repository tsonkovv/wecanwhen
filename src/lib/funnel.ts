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
