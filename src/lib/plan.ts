import { findCandidateWindows, type CandidateWindow, type ParticipantAvailability } from "./domain/availability";
import { addDays, dayBounds, isoFromMs, todayISO, weekDays } from "./dates";
import type { Space, State } from "./store";

export function participantsFor(s: State, space: Space, memberIds?: string[]): ParticipantAvailability[] {
  const ids = memberIds ?? space.members.map((m) => m.id);
  return ids.map((id) => ({
    participantId: id,
    intervals: s.availability
      .filter((a) => a.spaceId === space.id && a.memberId === id)
      .map(({ start, end, status }) => ({ start, end, status })),
  }));
}

export interface DayPlan {
  date: string;
  windows: CandidateWindow[];
  confirmed?: CandidateWindow;
}

/**
 * Windows for each day of a week. The intersection runs once over the whole
 * week (plus the night after its last day), so a shared window that crosses
 * midnight, like an overnight shift, stays one window instead of being cut
 * in two at 00:00. Each window is listed under the local day it starts on,
 * so one that began the night before the week belongs to the previous week.
 */
export function weekPlan(s: State, space: Space, weekStart: string, minHours: number, memberIds?: string[], now = Date.now()): DayPlan[] {
  const ps = participantsFor(s, space, memberIds);
  const days = weekDays(weekStart);
  const weekStart0 = dayBounds(days[0]).rangeStart;
  const weekEnd = dayBounds(days[days.length - 1]).rangeEnd;
  // One day either side: the last night's windows may run past the week, and a
  // window already running at the week's first midnight is seen whole (then dropped below).
  const rangeEnd = dayBounds(isoFromMs(weekEnd)).rangeEnd;
  const lookBack = dayBounds(addDays(days[0], -1)).rangeStart;
  const rangeStart = Math.max(lookBack, Math.min(now, weekEnd)); // never suggest the past
  const all = ps.length < 2 && space.kind !== "personal"
    ? []
    : findCandidateWindows(ps, { rangeStart, rangeEnd, minDurationMs: minHours * 3_600_000 })
        .filter((w) => w.start < weekEnd && w.start >= weekStart0);
  return days.map((date) => {
    const windows = all.filter((w) => isoFromMs(w.start) === date);
    return { date, windows, confirmed: windows.find((w) => w.kind === "confirmed") };
  });
}

/** Next confirmed shared window across shared spaces in scope, within 14 days. */
export function nextSharedTime(s: State): { space: Space; window: CandidateWindow } | null {
  const shared = s.spaces.filter((x) => x.kind !== "personal" && x.members.length >= 2 && (!s.activeSpaceId || x.id === s.activeSpaceId));
  let best: { space: Space; window: CandidateWindow } | null = null;
  const t = todayISO();
  for (const space of shared) {
    for (const wk of [0, 7]) {
      const days = weekPlan(s, space, addDays(t, wk), 1);
      for (const d of days) {
        if (d.confirmed && (!best || d.confirmed.start < best.window.start)) best = { space, window: d.confirmed };
      }
    }
  }
  return best;
}

/** Coarse per-member summary for a day, for the week grid. */
export function memberDay(s: State, spaceId: string, memberId: string, date: string): "free" | "busy" | "mixed" | "unknown" {
  const { rangeStart, rangeEnd } = dayBounds(date);
  const ivs = s.availability.filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.end > rangeStart && a.start < rangeEnd);
  const free = ivs.some((i) => i.status === "free");
  const busy = ivs.some((i) => i.status === "busy");
  return free && busy ? "mixed" : free ? "free" : busy ? "busy" : "unknown";
}
