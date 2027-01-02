/**
 * What is shared today, as rows for the "Today together" card (WCW-261): the plan that is on, what is to be done today, what is
 * left to buy. Only from spaces somebody else has joined, never what only you can see, and only from cards that aren't switched
 * off: a card you hid stays hidden. The cards of their own then show the rest. No React.
 */
import { cloudEnabled } from "./cloud/client";
import { dayBounds } from "./dates";
import { othersHere } from "./domain/people";
import { answerFor } from "./domain/planAnswers";
import { remindOf } from "./domain/remind";
import { isRepeat } from "./domain/repeat";
import { inScope, ME, type CalEvent, type ShopItem, type State, type Task } from "./store";

/** More to buy than this is one row that says how much. */
export const SHOP_ROWS = 3;

/** Which cards are on Today, so what they would show may stand here. */
export interface DayTakes { tasks: boolean; chores: boolean; shopping: boolean }
export type DayRow =
  /** on right now: ticked once it happened */
  | { kind: "now"; id: string; plan: CalEvent }
  | { kind: "later"; id: string; plan: CalEvent }
  | { kind: "task"; id: string; task: Task }
  | { kind: "shop"; id: string; item: ShopItem }
  | { kind: "buy"; id: string; spaceId: string; n: number; items: ShopItem[] };

/** The spaces the card and its points are about: those in view that somebody else is really in. */
export const joinedSpaces = (s: State, canJoin = cloudEnabled): Set<string> =>
  new Set(s.spaces.filter((x) => x.kind !== "personal" && (!s.activeSpaceId || x.id === s.activeSpaceId) && othersHere(x, canJoin).size > 0).map((x) => x.id));

/** Whether a to-do that is still open stands in the card instead of in its own list. */
export const takesTask = (t: Task, joined: ReadonlySet<string>, today: string, takes: DayTakes): boolean =>
  joined.has(t.spaceId) && !t.private && !!t.due && t.due <= today && !remindOf(t) && (takes.tasks || (takes.chores && isRepeat(t.repeat)));

interface Options {
  now: number; today: string; takes: DayTakes;
  /** the plan the countdown above the card is about: no row for it until it has begun */
  counted?: string;
  /** Plans that keep their place although they were answered here, or are over by now: what was said stands there (PlanSaid.tsx). */
  stay?: ReadonlySet<string>;
  /** Things that are ticked but still stand where they were (./ticking.ts). */
  still?: <T extends { id: string; done: boolean }>(items: T[]) => T[];
}

export function dayRows(s: State, joined: ReadonlySet<string>, { now, today, takes, counted, stay = new Set(), still = (items) => items.filter((x) => !x.done) }: Options): DayRow[] {
  if (!joined.size) return [];
  const { rangeEnd } = dayBounds(today);
  const plans = inScope(s, s.events)
    .filter((e) => joined.has(e.spaceId) && (stay.has(e.id) || (e.end > now && e.start < rangeEnd && e.rsvp?.[ME] !== "no" && (e.start <= now ? !answerFor(s.activity, e) : e.id !== counted))))
    .sort((a, b) => a.start - b.start)
    .map((plan): DayRow => ({ kind: plan.start <= now ? "now" : "later", id: plan.id, plan }));

  // Mine and nobody's, somebody else's, what was left over; then by the hour, and in the order they were written.
  const rank = (t: Task) => (t.due! < today ? 2 : t.assignee && t.assignee !== ME ? 1 : 0);
  const tasks = still(s.tasks).filter((t) => takesTask(t, joined, today, takes))
    .sort((a, b) => rank(a) - rank(b) || a.due!.localeCompare(b.due!) || (a.time ?? "99").localeCompare(b.time ?? "99"))
    .map((task): DayRow => ({ kind: "task", id: task.id, task }));

  const bySpace = new Map<string, ShopItem[]>();
  if (takes.shopping) for (const x of still(s.shopping)) if (joined.has(x.spaceId)) bySpace.set(x.spaceId, [...(bySpace.get(x.spaceId) ?? []), x]);
  const shop = [...bySpace].flatMap(([spaceId, items]): DayRow[] =>
    items.length > SHOP_ROWS ? [{ kind: "buy", id: `buy ${spaceId}`, spaceId, n: items.length, items }] : items.map((item) => ({ kind: "shop", id: item.id, item })));
  return [...plans, ...tasks, ...shop];
}
