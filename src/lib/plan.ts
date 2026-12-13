import { findCandidateWindows, type CandidateWindow, type ParticipantAvailability } from "./domain/availability";
import { addDays, dayBounds, todayISO, weekDays } from "./dates";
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

export function weekPlan(s: State, space: Space, weekStart: string, minHours: number, memberIds?: string[]): DayPlan[] {
  const ps = participantsFor(s, space, memberIds);
  const now = Date.now();
  return weekDays(weekStart).map((date) => {
    const b = dayBounds(date);
    const rangeStart = Math.max(b.rangeStart, Math.min(now, b.rangeEnd)); // never suggest the past
    const windows = ps.length < 2 && space.kind !== "personal"
      ? []
      : findCandidateWindows(ps, { rangeStart, rangeEnd: b.rangeEnd, minDurationMs: minHours * 3_600_000 });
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
