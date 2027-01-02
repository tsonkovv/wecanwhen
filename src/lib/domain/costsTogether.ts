/**
 * Costs without the debt talk (WCW-217, WCW-D131): treats, a split nobody has to type,
 * ideas that fit the free time and the money, and what an hour together cost.
 * Pure: callers pass the clock and the data. No framework imports.
 *
 * NEXT_PUBLIC_COSTS_TOGETHER=beta shows it (release.yml sets that since 2026-12-23); anything
 * else hides it. Costs already saved stay as they are.
 */
import { msg } from "../i18n/msg";
import type { Currency } from "./money";
import type { Answer } from "./whosIn";

export const costsTogetherOn = (flag: string | undefined = process.env.NEXT_PUBLIC_COSTS_TOGETHER): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const COSTS_TOGETHER = costsTogetherOn();

interface CostLike { id: string; spaceId: string; paidBy: string; currency: Currency; totalMinor: number; date: string; shares: readonly { memberId: string; amountMinor: number }[]; treat?: boolean; eventId?: string; thanks?: readonly string[] }
interface PlanLike { id: string; spaceId: string; title: string; start: number; end: number; allDay?: boolean; rsvp?: Record<string, Answer> }

// ---------- whose turn ----------
/** How many treats back the turn looks. */
export const TURN_MEMORY = 6;

/**
 * Who might like to get this one: the person with the fewest treats among the space's last six.
 * A tie goes to whoever treated longest ago. Null until someone has treated: with no history
 * there is nothing to take turns on, and the app says nothing.
 * `costs` in the store's order: of two on the same day, the one listed first is the newer.
 */
export function whoseTurn(costs: readonly CostLike[], memberIds: readonly string[]): string | null {
  if (memberIds.length < 2) return null;
  const treats = costs.filter((c) => c.treat && memberIds.includes(c.paidBy)).map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.date.localeCompare(a.c.date) || a.i - b.i).slice(0, TURN_MEMORY).map((x) => x.c.paidBy);
  if (!treats.length) return null;
  const count = (id: string) => treats.filter((t) => t === id).length;
  const ago = (id: string) => { const i = treats.indexOf(id); return i < 0 ? Infinity : i; };
  return [...memberIds].sort((a, b) => count(a) - count(b) || (ago(b) === ago(a) ? 0 : ago(b) - ago(a)))[0];
}

// ---------- the split nobody types ----------
/**
 * Who was there, from the plan's own answers: the people going, else everyone who didn't say no.
 * `cannotSay`: names nobody has joined as yet. No answer from them says nothing, so they stay in (WCW-256).
 */
export function wereThere(rsvp: Record<string, Answer> | undefined, memberIds: readonly string[], cannotSay: readonly string[] = []): string[] {
  const isGoing = (id: string) => rsvp?.[id] === "going";
  if (memberIds.some(isGoing)) return memberIds.filter((id) => isGoing(id) || (!rsvp?.[id] && cannotSay.includes(id)));
  const notOut = memberIds.filter((id) => rsvp?.[id] !== "no");
  return notOut.length ? notOut : [...memberIds];
}

const DAY = 86_400_000;
/** A shared plan that ended in the last three days (or is on now) and has no cost yet: the newest one. */
export function planWithoutCost<P extends PlanLike>(plans: readonly P[], costs: readonly CostLike[], spaceId: string, now: number): P | null {
  const has = new Set(costs.map((c) => c.eventId).filter(Boolean));
  return plans.filter((p) => p.spaceId === spaceId && !p.allDay && p.start <= now && now - p.end < 3 * DAY && !has.has(p.id)).sort((a, b) => b.start - a.start)[0] ?? null;
}

/** Someone else covered something you were part of in the last week, and you haven't said thanks: the newest one. */
export function toThank<C extends CostLike>(costs: readonly C[], me: string, today: string, members: (spaceId: string) => readonly string[]): C | null {
  const from = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * DAY).toISOString().slice(0, 10);
  return costs.filter((c) => {
    const ids = members(c.spaceId);
    return c.paidBy !== me && ids.includes(me) && ids.includes(c.paidBy) && c.date >= from && c.date <= today && !c.thanks?.includes(me)
      && (c.treat || (!!c.eventId && c.shares.some((s) => s.memberId === me && s.amountMinor > 0)));
  }).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
}

// ---------- ideas you can afford ----------
export type When = "morning" | "day" | "evening" | "any";
export interface PlanIdea { title: string; hours: number; when: When; /** Rough price per person in whole units: koruna, and euro (also used for £ and $). */ kc: number; eur: number }

/** Rough guesses, and the screen says so. No places, no ads: only kinds of things to do. */
export const PLAN_IDEAS: readonly PlanIdea[] = [
  { title: msg("A walk with tea in a flask"), hours: 2, when: "day", kc: 0, eur: 0 },
  { title: msg("Cook what’s in the fridge"), hours: 2, when: "any", kc: 0, eur: 0 },
  { title: msg("Board games at home"), hours: 2, when: "any", kc: 0, eur: 0 },
  { title: msg("Phones off, music on"), hours: 1, when: "evening", kc: 0, eur: 0 },
  { title: msg("Coffee and one cake, two forks"), hours: 1, when: "day", kc: 90, eur: 5 },
  { title: msg("Breakfast out of a bakery bag"), hours: 1, when: "morning", kc: 70, eur: 4 },
  { title: msg("Film at home with good snacks"), hours: 3, when: "evening", kc: 75, eur: 4 },
  { title: msg("Swimming pool"), hours: 2, when: "any", kc: 130, eur: 7 },
  { title: msg("Museum or gallery"), hours: 2, when: "day", kc: 200, eur: 12 },
  { title: msg("Cinema"), hours: 3, when: "any", kc: 230, eur: 12 },
  { title: msg("Bowling"), hours: 2, when: "evening", kc: 250, eur: 12 },
  { title: msg("Ramen, sushi or pizza out"), hours: 2, when: "any", kc: 320, eur: 16 },
  { title: msg("Sauna"), hours: 3, when: "any", kc: 450, eur: 20 },
];

/** What two people would spend at most, in whole units: free, a little, a proper evening. */
export const BUDGETS: Record<Currency, readonly [number, number, number]> = { CZK: [0, 300, 1000], EUR: [0, 15, 45], USD: [0, 15, 45], GBP: [0, 15, 45], PLN: [0, 50, 170] };

const hourOf = (ms: number) => new Date(ms).getHours() + new Date(ms).getMinutes() / 60;

/** The day part ends at 18:00; an evening idea needs an hour of its own after 17:00. */
const HOURS_OF: Record<Exclude<When, "any">, readonly [number, number]> = { morning: [7, 11], day: [8, 18], evening: [17, 24] };

/** The part of a free time an idea can happen in: breakfast isn't planned for the evening of it (WCW-252). Empty when `end` isn't after `start`. */
export function hoursFor(when: When, w: { start: number; end: number }): { start: number; end: number } {
  if (when === "any") return w;
  const [lo, hi] = HOURS_OF[when], from = hourOf(w.start);
  const at = (h: number) => w.start + (h - from) * 3_600_000;
  return { start: Math.max(w.start, at(lo)), end: Math.min(w.end, at(hi)) };
}

/**
 * Ideas that fit both the free stretch and the money for `people`, the fullest use of the budget first
 * (free ones first when the budget is nothing). `capFor2` is a price for two and grows with the group.
 */
export function affordable(w: { start: number; end: number }, capFor2: number, currency: Currency, people: number, max = 4): (PlanIdea & { price: number })[] {
  const n = Math.max(1, people);
  const fits = (i: PlanIdea) => { const { start, end } = hoursFor(i.when, w); return end - start >= i.hours * 3_600_000; };
  return PLAN_IDEAS
    .filter(fits)
    .map((i) => ({ ...i, price: (currency === "CZK" ? i.kc : i.eur) * n }))
    .filter((i) => i.price <= (capFor2 / 2) * n)
    .sort((a, b) => b.price - a.price)
    .slice(0, max);
}

// ---------- what an hour together cost ----------
export interface HourRow { id: string; title: string; hours: number; minor: number }
export interface HourRecap { month: string; hours: number; minor: number; perHourMinor: number; currency: Currency; rows: HourRow[] }

const monthOfMs = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

/**
 * Hours from this month's finished plans, money from the costs that came from those plans, so rent
 * and shopping never count. A plan answered "it didn't happen" (or moved) is left out. One currency:
 * the one those costs use most; a plan paid in another is left out rather than guessed.
 * Null until at least one plan has a cost: with no money there is nothing to divide.
 */
export function hourRecap(plans: readonly PlanLike[], costs: readonly CostLike[], spaceId: string, month: string, now: number, didntHappen: (planId: string) => boolean = () => false): HourRecap | null {
  const done = plans.filter((p) => p.spaceId === spaceId && !p.allDay && p.end <= now && monthOfMs(p.start) === month && !didntHappen(p.id) && p.end > p.start);
  const ids = new Set(done.map((p) => p.id));
  const linked = costs.filter((c) => c.spaceId === spaceId && c.eventId && ids.has(c.eventId));
  if (!linked.length) return null;
  const n = new Map<Currency, number>();
  for (const c of linked) n.set(c.currency, (n.get(c.currency) ?? 0) + 1);
  const currency = [...n].sort((a, b) => b[1] - a[1])[0][0];
  const other = new Set(linked.filter((c) => c.currency !== currency).map((c) => c.eventId));
  const rows = done.filter((p) => !other.has(p.id)).map((p) => ({
    id: p.id, title: p.title, hours: (p.end - p.start) / 3_600_000,
    minor: linked.filter((c) => c.eventId === p.id).reduce((sum, c) => sum + c.totalMinor, 0),
  }));
  const hours = rows.reduce((h, r) => h + r.hours, 0);
  const minor = rows.reduce((m, r) => m + r.minor, 0);
  if (!hours) return null;
  return { month, hours, minor, perHourMinor: perHour(minor, hours), currency, rows: rows.sort((a, b) => a.minor / a.hours - b.minor / b.hours || b.hours - a.hours) };
}
/** Rounded to a whole koruna or euro: it is a feeling, not an invoice. */
export const perHour = (minor: number, hours: number) => Math.round(minor / hours / 100) * 100;
