/**
 * Overtime / swap simulator (roadmap 2026-12-20, B2, Pro). "What if I take an extra shift
 * on Thursday, or swap Saturday off?" shows which time together you would lose or gain
 * before anything is saved. The same edit is what "Make the change" writes, so what you
 * saw is exactly what you get. Nothing touches the store until then.
 */
import { minus } from "./domain/recovery";
import { addDays, isoFromMs } from "./dates";
import { weekPlan } from "./plan";
import { ME, type AvailabilityEntry, type Space, type State } from "./store";

export interface WhatIf {
  /** extra = a shift (busy) you might take; off = time you might swap free. */
  kind: "extra" | "off";
  start: number;
  end: number;
}

export interface WhatIfEdit {
  removeIds: string[];
  add: Omit<AvailabilityEntry, "id">[];
}

export interface Span { start: number; end: number }

export interface WhatIfResult {
  edit: WhatIfEdit;
  lost: Span[];
  gained: Span[];
}

/** My entries in this space that the change overlaps are trimmed around it; the change goes in. */
export function whatIfEdit(s: State, spaceId: string, change: WhatIf): WhatIfEdit {
  const mine = s.availability.filter((a) => a.spaceId === spaceId && a.memberId === ME && a.end > change.start && a.start < change.end);
  const add: Omit<AvailabilityEntry, "id">[] = mine.flatMap((a) =>
    minus(a, [change]).map((p) => ({ spaceId, memberId: ME, status: a.status, start: p.start, end: p.end })),
  );
  add.push({ spaceId, memberId: ME, status: change.kind === "extra" ? "busy" : "free", start: change.start, end: change.end });
  return { removeIds: mine.map((a) => a.id), add };
}

/** The state as it would be after the edit (never stored). */
export function withEdit(s: State, edit: WhatIfEdit): State {
  const gone = new Set(edit.removeIds);
  return { ...s, availability: [...s.availability.filter((a) => !gone.has(a.id)), ...edit.add.map((a, i) => ({ ...a, id: `what-if-${i}` }))] };
}

const merged = (spans: Span[]) =>
  [...spans].sort((a, b) => a.start - b.start).reduce<Span[]>((out, w) => {
    const last = out[out.length - 1];
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
    else out.push({ start: w.start, end: w.end });
    return out;
  }, []);

/**
 * Everyone-free time in the week around the change (the day before through 6 days after). A plan in
 * this space is time together too, so it stays in: a shift over a booked dinner costs that evening (WCW-251).
 */
function together(s: State, space: Space, from: string, minHours: number, now: number): Span[] {
  const events = s.events.filter((e) => e.spaceId !== space.id);
  // Whole stretches, put together again from their days: an hour left over at 6:00 is no change (WCW-253).
  return merged(weekPlan({ ...s, events }, space, from, 0, undefined, now).flatMap((d) => d.windows.filter((w) => w.kind === "confirmed")))
    .filter((w) => w.end - w.start >= minHours * 3_600_000);
}

/** Time together lost and gained if the change were made, at least `minHours` long, from now on. */
export function simulate(s: State, space: Space, change: WhatIf, minHours = 1, now = Date.now()): WhatIfResult {
  const edit = whatIfEdit(s, space.id, change);
  const from = addDays(isoFromMs(change.start), -1);
  const before = together(s, space, from, minHours, now);
  const after = together(withEdit(s, edit), space, from, minHours, now);
  const diff = (a: Span[], b: Span[]) => merged(a.flatMap((w) => minus(w, b))).filter((w) => w.end - w.start >= 15 * 60_000);
  return { edit, lost: diff(before, after), gained: diff(after, before) };
}
