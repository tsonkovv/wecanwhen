import { addDays, atLocal, hhmmFromMs, intervalFrom, isoFromMs, parseISODate } from "./dates";
import type { BusyInterval } from "./domain/icsImport";
import type { AvailabilityEntry } from "./store";
import { shiftOn, type Rotation } from "./domain/rotation";
import { NIGHT_MAX_MS, RECOVERY_MS } from "./domain/recovery";

/**
 * Faster ways to fill in free/busy (WCW-041): repeat last week, copy a day to the
 * rest of the week, and turn imported calendar busy times into entries.
 * All on the device's wall clock, so "free 18:00–22:00" stays 18:00–22:00 across
 * a clock change. Only empty days are filled: nothing anyone entered is replaced.
 */

export type NewEntry = Omit<AvailabilityEntry, "id">;

const dayGap = (a: string, b: string) => Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);

/** Entries of one person in one space that start on a local day. */
function startingOn(entries: AvailabilityEntry[], spaceId: string, memberId: string, iso: string) {
  return entries.filter((a) => a.spaceId === spaceId && a.memberId === memberId && isoFromMs(a.start) === iso);
}

/** The same entry moved from one local day to another, same wall-clock times. */
function moveTo(a: AvailabilityEntry, to: string): NewEntry | null {
  const from = isoFromMs(a.start);
  const endDay = addDays(to, dayGap(from, isoFromMs(a.end)));
  const start = atLocal(to, hhmmFromMs(a.start));
  const end = atLocal(endDay, hhmmFromMs(a.end));
  if (!(end > start)) return null; // e.g. a time the clocks skip that night
  return { spaceId: a.spaceId, memberId: a.memberId, status: a.status, start, end };
}

/** Copies each `from` day onto its `to` day for one person, skipping `to` days that already have entries. */
export function copyDays(entries: AvailabilityEntry[], spaceId: string, memberId: string, pairs: { from: string; to: string }[]): NewEntry[] {
  const out: NewEntry[] = [];
  for (const { from, to } of pairs) {
    if (startingOn(entries, spaceId, memberId, to).length > 0) continue;
    for (const a of startingOn(entries, spaceId, memberId, from)) {
      const moved = moveTo(a, to);
      if (moved) out.push(moved);
    }
  }
  return out;
}

/** Fills each person's empty days in `days` from the same weekday one week earlier. */
export function repeatLastWeek(entries: AvailabilityEntry[], spaceId: string, memberIds: string[], days: string[]): NewEntry[] {
  return memberIds.flatMap((m) => copyDays(entries, spaceId, m, days.map((d) => ({ from: addDays(d, -7), to: d }))));
}

/** Copies one person's day onto the later days in `days` that are still empty. */
export function copyDayForward(entries: AvailabilityEntry[], spaceId: string, memberId: string, date: string, days: string[]): NewEntry[] {
  return copyDays(entries, spaceId, memberId, days.filter((d) => d > date).map((to) => ({ from: date, to })));
}

/**
 * Imported busy times → busy entries for one person, minus the parts already
 * covered by a busy entry they have (so importing twice adds nothing).
 */
export function busyEntries(entries: AvailabilityEntry[], spaceId: string, memberId: string, busy: BusyInterval[]): NewEntry[] {
  const have = entries.filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.status === "busy").sort((a, b) => a.start - b.start);
  const out: NewEntry[] = [];
  for (const iv of busy) {
    let cur = iv.start;
    for (const h of have) {
      if (h.end <= cur || h.start >= iv.end) continue;
      if (h.start > cur) out.push({ spaceId, memberId, status: "busy", start: cur, end: h.start });
      cur = Math.max(cur, h.end);
      if (cur >= iv.end) break;
    }
    if (cur < iv.end) out.push({ spaceId, memberId, status: "busy", start: cur, end: iv.end });
  }
  return out;
}

/**
 * When a day we call free begins (WCW-252). After a stretch longer than any night shift, like 24 hours on duty,
 * its morning is sleep: Find time only knows the sleep after a night shift, and mustn't guess it after a weekend
 * away (NIGHT_MAX_MS), but here it is us who say "free", so we begin later.
 */
function dayBegins(busy: { start: number; end: number }[], day: string, from: string): number {
  const start = atLocal(day, from);
  return Math.max(start, ...busy.filter((b) => b.end - b.start > NIGHT_MAX_MS && isoFromMs(b.end) === day && b.end < atLocal(day, "12:00")).map((b) => b.end + RECOVERY_MS));
}

/**
 * After a calendar import: the rest of each day's waking hours (default 08:00–22:00)
 * counts as free, so the overlap shows at once. Only days with no "free" entry of
 * that person yet; busy times (old and new) are cut out.
 */
export function freeAround(entries: Pick<AvailabilityEntry, "spaceId" | "memberId" | "status" | "start" | "end">[], spaceId: string, memberId: string, days: string[], from = "08:00", to = "22:00"): NewEntry[] {
  const mine = entries.filter((a) => a.spaceId === spaceId && a.memberId === memberId);
  const out: NewEntry[] = [];
  for (const day of days) {
    if (mine.some((a) => a.status === "free" && isoFromMs(a.start) === day)) continue;
    const start = dayBegins(mine.filter((a) => a.status === "busy"), day, from), end = atLocal(day, to);
    const window: NewEntry = { spaceId, memberId, status: "free", start, end };
    out.push(...busyEntries(mine.filter((a) => a.status === "busy") as AvailabilityEntry[], spaceId, memberId, [window]).map((e) => ({ ...e, status: "free" as const })));
  }
  return out;
}

/**
 * Fills `days` from a rota (./domain/rotation.ts), only days the person left empty. Working shifts are busy; `offFree` marks days off free
 * 08:00–22:00; `afterFree` marks the evening after a day shift free until 22:00
 * (review 2026-12-16: a rota left every work evening unknown, so Find time found nothing).
 */
export function rotationEntries(entries: AvailabilityEntry[], spaceId: string, memberId: string, rotation: Rotation, start: string, days: string[], offFree = true, afterFree = offFree): NewEntry[] {
  const out: NewEntry[] = [];
  for (const day of days) {
    if (startingOn(entries, spaceId, memberId, day).length > 0) continue;
    const sh = shiftOn(rotation, start, day);
    if (sh.kind === "off") {
      const before = addDays(day, -1), on = shiftOn(rotation, start, before);
      if (offFree) out.push({ spaceId, memberId, status: "free", start: dayBegins(on.kind === "off" ? [] : [intervalFrom(before, on.from, on.to)], day, "08:00"), end: atLocal(day, "22:00") });
      continue;
    }
    const iv = intervalFrom(day, sh.from, sh.to);
    if (iv.end > iv.start) out.push({ spaceId, memberId, status: "busy", ...iv });
    // A day shift that ends before 22:00 on the same day leaves the evening free.
    if (afterFree && sh.kind === "day" && sh.from < sh.to && sh.to < "22:00") {
      const eve = intervalFrom(day, sh.to, "22:00");
      if (eve.end > eve.start) out.push({ spaceId, memberId, status: "free", ...eve });
    }
  }
  return out;
}
