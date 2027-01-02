import { addDays, atLocal, todayISO } from "./dates";
import { freeOf, nextQuarter, participantsFor, sharedWindows, withSleep } from "./plan";
import { ME, type CalEvent, type Space, type State } from "./store";

/**
 * "Who's free tonight" (WCW-057): from what people marked, never a guess.
 * Nothing marked stays unknown.
 * Late at night it looks at tomorrow evening instead.
 * An evening that is already planned isn't free either, however it was marked (WCW-251).
 * One free hour of what is left makes it free, the shortest time Find time offers, also after a shift until
 * 19:00: any busy minute used to take the whole evening (WCW-057, changed in WCW-252).
 * My own evening goes by the same rule and counts: everyone is free only with an hour that all of us have (WCW-252).
 */
export type Evening = "free" | "busy" | "unknown";
export interface TonightPerson { key: string; name: string; spaceId: string; memberId: string; status: Evening; /** What the two of you have planned then. */ plan?: CalEvent }

export const EVENING = { from: "18:00", to: "23:00", rollAfter: 22 } as const;

export function eveningOf(now = Date.now()): { day: string; start: number; end: number; tomorrow: boolean } {
  const tomorrow = new Date(now).getHours() >= EVENING.rollAfter;
  const day = tomorrow ? addDays(todayISO(), 1) : todayISO();
  return { day, start: atLocal(day, EVENING.from), end: atLocal(day, EVENING.to), tomorrow };
}

const HOUR = 3_600_000;

/** One person's evening from `from` on, by the same rule as every offered time: work, a plan, a to-do with a time and sleep take hours of it. */
export function eveningStatus(s: State, space: Space, memberId: string, from: number, end: number): Evening {
  if (freeOf(s, space, memberId, from, end, HOUR).length) return "free";
  return withSleep(participantsFor(s, space, [memberId]))[0].intervals.some((x) => x.status === "busy" && x.end > from && x.start < end) ? "busy" : "unknown";
}

/** Everyone else in the shared spaces on show, once each (the first space they share with you). */
export function tonight(s: State, now = Date.now()) {
  const ev = eveningOf(now);
  const spaces = s.spaces.filter((x) => x.kind !== "personal" && x.members.length >= 2 && (!s.activeSpaceId || x.id === s.activeSpaceId));
  // What is still to come of that evening: something that takes no hours, or is over, leaves it as it was marked.
  const from = Math.max(ev.start, now);
  const on = (e: { start: number; end: number }) => e.end > from && e.start < ev.end;
  const mine = s.events.filter((e) => !e.allDay && on(e) && e.rsvp?.[ME] !== "no").sort((a, b) => a.start - b.start);
  const keyOf = (sp: Space, m: Space["members"][number]) => m.name.trim().toLowerCase() || `${sp.id}:${m.id}`;
  const seen = new Set<string>();
  const people: TonightPerson[] = [];
  for (const sp of spaces) {
    for (const m of sp.members) {
      if (m.id === ME) continue;
      const key = keyOf(sp, m);
      if (seen.has(key)) continue;
      seen.add(key);
      const plan = mine.find((e) => spaces.some((x) => x.id === e.spaceId && x.members.some((y) => y.id !== ME && keyOf(x, y) === key && e.rsvp?.[y.id] !== "no")));
      people.push({ key, name: m.name, spaceId: sp.id, memberId: m.id, status: plan ? "busy" : eveningStatus(s, sp, m.id, from, ev.end), ...(plan ? { plan } : {}) });
    }
  }
  const order: Record<Evening, number> = { free: 0, unknown: 1, busy: 2 };
  people.sort((a, b) => Number(!!b.plan) - Number(!!a.plan) || order[a.status] - order[b.status]);
  // "Plan tonight" is for an hour that everybody in a space has, me too: hours of only one of us opened a plan I couldn't come to.
  // With somebody who has a plan with me tonight the evening is settled, also when an hour of it is left.
  const isIn = (sp: Space, p: TonightPerson) => sp.members.some((m) => keyOf(sp, m) === p.key);
  const windowIn = (sp: Space) => people.some((p) => p.plan && isIn(sp, p)) ? undefined : sharedWindows(s, sp, { from: nextQuarter(from), to: ev.end, minMs: HOUR })[0];
  const mineIn = (sp: Space) => eveningStatus(s, sp, ME, from, ev.end);
  const first = people.find((p) => p.status === "free");
  const space = spaces.find(windowIn) ?? spaces.find((x) => x.id === first?.spaceId) ?? spaces.find((x) => mineIn(x) === "free") ?? spaces[0];
  const window = space && windowIn(space);
  const everyone = !!window && people.every((p) => p.status === "free" && isIn(space, p));
  return { ...ev, people, spaceId: space?.id ?? null, mine: space ? mineIn(space) : "unknown" as Evening, window, everyone };
}
