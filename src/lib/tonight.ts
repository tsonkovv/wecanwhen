import { addDays, atLocal, todayISO } from "./dates";
import { planBusy } from "./plan";
import { ME, type CalEvent, type Space, type State } from "./store";

/**
 * "Who's free tonight" (WCW-057): from what people marked, never a guess.
 * Busy anywhere in the evening wins over free; nothing marked stays unknown.
 * Late at night it looks at tomorrow evening instead.
 * An evening that is already planned isn't free either, however it was marked (WCW-251).
 */
export type Evening = "free" | "busy" | "unknown";
export interface TonightPerson { key: string; name: string; spaceId: string; memberId: string; status: Evening; /** What the two of you have planned then. */ plan?: CalEvent }

export const EVENING = { from: "18:00", to: "23:00", rollAfter: 22 } as const;

export function eveningOf(now = Date.now()): { day: string; start: number; end: number; tomorrow: boolean } {
  const tomorrow = new Date(now).getHours() >= EVENING.rollAfter;
  const day = tomorrow ? addDays(todayISO(), 1) : todayISO();
  return { day, start: atLocal(day, EVENING.from), end: atLocal(day, EVENING.to), tomorrow };
}

export function eveningStatus(s: Pick<State, "availability">, spaceId: string, memberId: string, start: number, end: number): Evening {
  const ivs = s.availability.filter((a) => a.spaceId === spaceId && a.memberId === memberId && a.end > start && a.start < end);
  if (ivs.some((a) => a.status === "busy")) return "busy";
  return ivs.some((a) => a.status === "free") ? "free" : "unknown";
}

/** Everyone else in the shared spaces on show, once each (the first space they share with you). */
export function tonight(s: State, now = Date.now()) {
  const ev = eveningOf(now);
  const spaces = s.spaces.filter((x) => x.kind !== "personal" && x.members.length >= 2 && (!s.activeSpaceId || x.id === s.activeSpaceId));
  // A plan that is still on that evening; one that takes no hours, or is over, leaves it as it was marked.
  const on = (e: { start: number; end: number }) => e.end > Math.max(ev.start, now) && e.start < ev.end;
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
      const taken = plan || planBusy(s, sp.id, m.id).some(on);
      people.push({ key, name: m.name, spaceId: sp.id, memberId: m.id, status: taken ? "busy" : eveningStatus(s, sp.id, m.id, ev.start, ev.end), ...(plan ? { plan } : {}) });
    }
  }
  const order: Record<Evening, number> = { free: 0, unknown: 1, busy: 2 };
  people.sort((a, b) => Number(!!b.plan) - Number(!!a.plan) || order[a.status] - order[b.status]);
  const me = spaces.length ? eveningStatus(s, spaces[0].id, ME, ev.start, ev.end) : "unknown";
  return { ...ev, people, me, spaceId: people.find((p) => p.status === "free")?.spaceId ?? spaces[0]?.id ?? null };
}
