/**
 * Setup's first week (WCW-167, funnel brief 2026-12-19): shift workers paint the
 * next 7 days from Early / Late / Night / Off, people on regular hours tap their
 * free evenings. The answers become ordinary availability, the same entries Paint
 * makes, in every space the person is in once setup has made them.
 */
import { addDays } from "./dates";
import { STARTER_STAMPS, stampEntry, type Stamp, type Target } from "./paint";
import type { AvailabilityEntry } from "./store";

/** Day ("YYYY-MM-DD") → what was painted: a starter stamp id, or "evening". */
export type WeekDraft = Record<string, string>;

export const EVENING: Stamp = { id: "evening", name: "Evening", status: "free", from: "18:00", to: "22:00", hue: "green" };
export const SETUP_STAMPS: Stamp[] = STARTER_STAMPS;

export const nextDays = (today: string, n = 7) => Array.from({ length: n }, (_, i) => addDays(today, i));

const stampOf = (id: string) => (id === EVENING.id ? EVENING : SETUP_STAMPS.find((s) => s.id === id) ?? null);

/** The entries a draft makes for each target; `repeat` copies it onto the week after too. */
export function weekEntries(draft: WeekDraft, targets: Target[], repeat = false): Omit<AvailabilityEntry, "id">[] {
  const out: Omit<AvailabilityEntry, "id">[] = [];
  for (const [day, id] of Object.entries(draft)) {
    const st = stampOf(id);
    if (!st) continue;
    for (const t of targets) {
      for (const d of repeat ? [day, addDays(day, 7)] : [day]) {
        const e = stampEntry(st, { ...t, label: false }, d);
        if (e) out.push(e);
      }
    }
  }
  return out;
}
