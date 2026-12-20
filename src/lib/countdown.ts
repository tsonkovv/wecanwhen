import { findCandidateWindows } from "./domain/availability";
import { addDays, isoFromMs, todayISO } from "./dates";
import { participantsFor, restedWindows } from "./plan";
import type { CalEvent, Space, State } from "./store";

/**
 * Countdown to together (roadmap 2026-12-20, A3): the one line Today opens with,
 * "Next evening together Thu 19:00, in 2 days". Whichever comes first of the next
 * shared plan and the next time everyone in a shared space has marked free
 * (an hour or more, within two weeks). Wall-clock: the device's own time zone,
 * so night shifts that cross midnight count as one stretch of busy.
 */
export type Part = "morning" | "afternoon" | "evening" | "night";
export type Together =
  | { kind: "plan"; space: Space; event: CalEvent; start: number; end: number; part: Part }
  | { kind: "free"; space: Space; start: number; end: number; part: Part; now: boolean };

export const COUNTDOWN_DAYS = 14;
const HOUR = 3_600_000;

/** Morning 05–12, afternoon 12–17, evening 17–22, night 22–05 (local clock). */
export function partOf(ms: number): Part {
  const h = new Date(ms).getHours();
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 22 ? "evening" : "night";
}

/** Shared spaces Today looks at: two or more people, in the space being looked at if one is picked. */
const sharedSpaces = (s: State) => s.spaces.filter((x) => x.kind !== "personal" && x.members.length >= 2 && (!s.activeSpaceId || x.id === s.activeSpaceId));

/** The first stretch, starting before the cut-off, when everyone in the space is free for an hour or more (already running counts). */
export function nextFree(s: State, space: Space, now: number): { start: number; end: number } | null {
  const rangeEnd = now + COUNTDOWN_DAYS * 86_400_000;
  const ps = participantsFor(s, space);
  // Sleep after a night shift is never the next time together (roadmap B1).
  const ws = restedWindows(ps, findCandidateWindows(ps, { rangeStart: now, rangeEnd: rangeEnd + 12 * HOUR, minDurationMs: HOUR, includePossible: false }), HOUR)
    .filter((w) => w.start < rangeEnd && w.end - Math.max(w.start, now) >= HOUR)
    .sort((a, b) => a.start - b.start);
  return ws[0] ? { start: ws[0].start, end: ws[0].end } : null;
}

export function nextTogether(s: State, now: number): Together | null {
  const spaces = sharedSpaces(s);
  if (!spaces.length) return null;
  const until = now + COUNTDOWN_DAYS * 86_400_000;
  let best: Together | null = null;
  for (const ev of s.events) {
    const space = spaces.find((x) => x.id === ev.spaceId);
    if (!space || ev.end <= now || ev.start > until) continue;
    if (!best || ev.start < best.start) best = { kind: "plan", space, event: ev, start: ev.start, end: ev.end, part: partOf(ev.start) };
  }
  for (const space of spaces) {
    const w = nextFree(s, space, now);
    if (!w) continue;
    // A plan at the same time wins: it's the same evening, with a name.
    if (!best || w.start < best.start) best = { kind: "free", space, start: w.start, end: w.end, part: partOf(Math.max(w.start, now)), now: w.start <= now };
  }
  return best;
}

/** How far away, in words the card can translate: "now", minutes, hours, today, tomorrow or days. */
export type Until = { unit: "now" } | { unit: "min" | "h" | "days"; n: number } | { unit: "today" | "tomorrow" };

export function untilText(start: number, now: number, today = todayISO()): Until {
  if (start <= now) return { unit: "now" };
  const day = isoFromMs(start);
  if (day === today) {
    const min = Math.round((start - now) / 60_000);
    return min < 60 ? { unit: "min", n: Math.max(1, min) } : min < 6 * 60 ? { unit: "h", n: Math.round(min / 60) } : { unit: "today" };
  }
  if (day === addDays(today, 1)) return { unit: "tomorrow" };
  let n = 1;
  while (addDays(today, n) < day && n < 400) n++;
  return { unit: "days", n };
}
