import { addDays, parseISODate } from "./dates";
import { rotationById } from "./domain/rotation";
import { rotationEntries, type NewEntry } from "./fill";
import { startingOn, stampEntry, type Stamp, type Target } from "./paint";
import type { AvailabilityEntry } from "./store";

/**
 * Rota that repeats by itself (roadmap 2026-12-20, A2). Someone fills their rota once,
 * from a common pattern (2-2-3, 4 on 4 off…) or from a cycle they painted, and ticks
 * "keep it going". From then on, every time the app opens, the weeks ahead fill in
 * so month two takes no taps at all.
 *
 * Only days that are still empty and were never filled before are touched: `filledTo`
 * is the last day already handled, so a day someone cleared on purpose stays clear.
 * The saved rota lives on this device (the painted days themselves sync as usual).
 */
export type SavedRota =
  | { kind: "preset"; id: string; start: string; offFree: boolean; afterFree: boolean; filledTo: string }
  /** `days`: the stamp ids painted on each day of one cycle, from `start` (empty = left alone). */
  | { kind: "cycle"; start: string; days: string[][]; filledTo: string };

/** How far ahead the rota keeps filled: always the next six weeks. */
export const ROTA_AHEAD_DAYS = 42;
export const MAX_CYCLE = 28;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function parseRota(raw: unknown): SavedRota | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.start !== "string" || !ISO.test(r.start) || typeof r.filledTo !== "string" || !ISO.test(r.filledTo)) return null;
  if (r.kind === "preset") {
    if (typeof r.id !== "string" || !rotationById(r.id)) return null;
    return { kind: "preset", id: r.id, start: r.start, offFree: r.offFree !== false, afterFree: r.afterFree !== false, filledTo: r.filledTo };
  }
  if (r.kind === "cycle") {
    if (!Array.isArray(r.days) || r.days.length < 1 || r.days.length > MAX_CYCLE) return null;
    const days = r.days.map((d) => (Array.isArray(d) ? d.filter((x): x is string => typeof x === "string").slice(0, 8) : []));
    if (!days.some((d) => d.length)) return null;
    return { kind: "cycle", start: r.start, days, filledTo: r.filledTo };
  }
  return null;
}

const dayNo = (iso: string) => Math.round(parseISODate(iso).getTime() / 86_400_000);

/** The days a fill on `today` covers: after what was already filled, up to ROTA_AHEAD_DAYS ahead. */
export function daysToFill(rota: Pick<SavedRota, "filledTo">, today: string, ahead = ROTA_AHEAD_DAYS): string[] {
  const last = addDays(today, ahead - 1);
  const from = rota.filledTo >= today ? addDays(rota.filledTo, 1) : today;
  const out: string[] = [];
  for (let d = from; d <= last; d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * What the saved rota adds on the days still to fill, for everyone it paints for.
 * Days that already hold anything (for that person in that space) are left alone.
 */
export function rotaEntries(entries: AvailabilityEntry[], rota: SavedRota, stamps: Stamp[], targets: Target[], days: string[]): NewEntry[] {
  if (rota.kind === "preset") {
    const r = rotationById(rota.id);
    if (!r) return [];
    const after = rota.afterFree && (r.cycle.includes("D") || r.cycle.includes("W"));
    return targets.flatMap((t) => rotationEntries(entries, t.spaceId, t.memberId, r, rota.start, days, rota.offFree, after));
  }
  const n = rota.days.length;
  const out: NewEntry[] = [];
  for (const day of days) {
    const ids = rota.days[(((dayNo(day) - dayNo(rota.start)) % n) + n) % n];
    const on = ids.map((id) => stamps.find((s) => s.id === id)).filter((s): s is Stamp => !!s);
    if (!on.length) continue;
    for (const t of targets) {
      if (startingOn(entries, t, day).length) continue;
      for (const st of on) {
        const e = stampEntry(st, t, day);
        if (e) out.push(e);
      }
    }
  }
  return out;
}

/** One autofill run: what to add and the rota with its new `filledTo`. Null when there is nothing to do. */
export function autofill(entries: AvailabilityEntry[], rota: SavedRota, stamps: Stamp[], targets: Target[], today: string): { add: NewEntry[]; rota: SavedRota } | null {
  const days = daysToFill(rota, today);
  if (!days.length || !targets.length) return null;
  return { add: rotaEntries(entries, rota, stamps, targets, days), rota: { ...rota, filledTo: days[days.length - 1] } };
}

/**
 * What "Repeat a rota" starts from while a painted cycle is saved (WCW-252): its own days, from the start of the cycle
 * that is running. The days painted now can hold a swap, and that was copied into every cycle after it. Null for a
 * preset ("Common rotas" is where that is chosen) and for a rota whose buttons are gone.
 */
export function savedCycle(rota: SavedRota | null, stamps: Stamp[], today: string): { start: string; days: Stamp[][] } | null {
  if (rota?.kind !== "cycle") return null;
  const days = rota.days.map((ids) => ids.map((id) => stamps.find((s) => s.id === id)).filter((s): s is Stamp => !!s));
  if (!days.some((d) => d.length)) return null;
  const past = Math.max(0, Math.floor((dayNo(today) - dayNo(rota.start)) / days.length));
  return { start: addDays(rota.start, past * days.length), days };
}

/** The stamps painted on each day of one cycle, for saving a painted rota. */
export function cycleOf(on: (day: string) => Stamp[], start: string, length: number): string[][] {
  return Array.from({ length: Math.min(Math.max(1, length), MAX_CYCLE) }, (_, i) => on(addDays(start, i)).map((s) => s.id));
}
