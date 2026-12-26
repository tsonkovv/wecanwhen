/**
 * Sleep-aware time together (roadmap 2026-12-20, B1). After a night shift the hours
 * that follow are for sleep, so they are never offered as the best time to meet,
 * even when the person marked the whole day free. Free plans get that rule ("recovery");
 * Pro also ranks shared windows by how rested everyone is ("golden hours") and names
 * the best hour to start.
 *
 * Times are epoch ms; the wall clock comes in as `hourOf` (local hour 0–23.99) so this
 * stays free of time-zone code. No framework imports.
 */
import type { AvailabilityInterval } from "./availability";

/** A busy stretch counts as a night shift when it runs at least this long across 03:00 local. */
export const NIGHT_MIN_MS = 5 * 3_600_000;
/**
 * ...and at most this long. A longer busy stretch ("away all weekend", or the unmarked days
 * of a kept Free Together link) is not one shift, so it leaves no sleep behind it (fix batch
 * 2026-12-20: kept links lost every evening that followed a busy day).
 */
export const NIGHT_MAX_MS = 16 * 3_600_000;
/** How long after a night shift ends someone is asleep or getting there. */
export const RECOVERY_MS = 7 * 3_600_000;
/** Quiet hours: never ranked golden, whoever is free. */
export const QUIET_FROM = 23;
export const QUIET_TO = 8;

export type HourOf = (ms: number) => number;

/** True when [start, end) covers 03:00 local on some night and is as long as a shift (5–16 h). A long night out is a plan, not a shift. */
export function isNightShift(iv: Pick<AvailabilityInterval, "start" | "end" | "status" | "plan">, hourOf: HourOf): boolean {
  if (iv.status !== "busy" || iv.plan || iv.end - iv.start < NIGHT_MIN_MS || iv.end - iv.start > NIGHT_MAX_MS) return false;
  // Walk the stretch hour by hour (shifts are at most a day or so): is 03:00 inside it?
  for (let t = iv.start; t < iv.end; t += 3_600_000) {
    const h = hourOf(t);
    if (h >= 2 && h < 4) return true;
  }
  return false;
}

/** The recovery stretches after each night shift in someone's busy times. */
export function recoveryAfter(intervals: AvailabilityInterval[], hourOf: HourOf, recovery = RECOVERY_MS): { start: number; end: number }[] {
  return intervals
    .filter((iv) => isNightShift(iv, hourOf))
    .map((iv) => ({ start: iv.end, end: iv.end + recovery }))
    .sort((a, b) => a.start - b.start);
}

/** Cuts [start, end) around the blocked stretches; returns what is left, in order. */
export function minus(window: { start: number; end: number }, blocked: { start: number; end: number }[]): { start: number; end: number }[] {
  let parts = [{ start: window.start, end: window.end }];
  for (const b of blocked) {
    parts = parts.flatMap((p) => {
      if (b.end <= p.start || b.start >= p.end) return [p];
      return [
        ...(b.start > p.start ? [{ start: p.start, end: b.start }] : []),
        ...(b.end < p.end ? [{ start: b.end, end: p.end }] : []),
      ];
    });
  }
  return parts;
}

/** Shared free windows with everyone's recovery taken out, keeping only parts at least `minMs` long. */
export function rested<T extends { start: number; end: number }>(windows: T[], recovery: { start: number; end: number }[], minMs: number): (T & { cut: boolean })[] {
  return windows.flatMap((w) => {
    const parts = minus(w, recovery).filter((p) => p.end - p.start >= minMs);
    const cut = parts.length !== 1 || parts[0].start !== w.start || parts[0].end !== w.end;
    return parts.map((p) => ({ ...w, start: p.start, end: p.end, cut }));
  });
}

/**
 * Golden-hour score of an hour starting at `t` (Pro): evenings after rest score highest,
 * quiet hours and the hours just after recovery lowest. 0..100.
 */
export function hourScore(t: number, hourOf: HourOf, recovery: { start: number; end: number }[]): number {
  const h = hourOf(t);
  if (h >= QUIET_FROM || h < QUIET_TO) return 0;
  // Most people's social peak: 18–21, then afternoon, then morning.
  let s = h >= 18 && h < 21 ? 90 : h >= 17 && h < 22 ? 75 : h >= 12 ? 60 : 45;
  // Still groggy in the two hours after recovery ends.
  if (recovery.some((r) => t >= r.end && t < r.end + 2 * 3_600_000)) s -= 30;
  return Math.max(0, s);
}

/** The best time to start inside a window (a half hour, or the window's own start) and its score; ties go to the earliest. */
export function goldenStart(w: { start: number; end: number }, minMs: number, hourOf: HourOf, recovery: { start: number; end: number }[]): { at: number; score: number } {
  let best = { at: w.start, score: hourScore(w.start, hourOf, recovery) };
  // Half-hour steps, so zones with a half-hour offset still get "on the hour" starts.
  const HALF = 1_800_000;
  for (let t = Math.ceil(w.start / HALF) * HALF; t + minMs <= w.end; t += HALF) {
    const score = hourScore(t, hourOf, recovery);
    if (score > best.score) best = { at: t, score };
  }
  return best;
}
