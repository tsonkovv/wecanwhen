/**
 * Today is a stack of cards each person arranges for themselves (WCW-057).
 * Pure: no React, no storage. The chosen layout lives in device prefs
 * (./prefs.ts, `todayLayout`), never in shared data, so arranging Today never
 * changes anything for the other people in a space.
 *
 * Until someone arranges Today, the order follows the kind of space they use
 * most: a couple sees tonight first, a household its chores and groceries,
 * friends their polls and the link to rope in someone new.
 */

import type { CardLayout } from "./cardLayout";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { msg } from "./i18n/msg";

const ALL = [
  "next", "day", "tonight", "upcoming", "polls", "tasks", "chores", "shopping", "balances", "together", "shifts", "photos", "budget", "reminders",
] as const;
export type Widget = (typeof ALL)[number];
/** "Today together" (WCW-261) is there with its switch only. */
export const WIDGETS: readonly Widget[] = TOGETHER_SCORE ? ALL : ALL.filter((w) => w !== "day");

export const WIDGET_META: Record<Widget, { label: string; hint: string }> = {
  next: { label: msg("Next shared time"), hint: msg("Your next confirmed time together") },
  day: { label: msg("Today together"), hint: msg("What’s shared today to tick off, and your week’s points") },
  tonight: { label: msg("Who’s free tonight"), hint: msg("Who has marked this evening free") },
  upcoming: { label: msg("Coming up this week"), hint: msg("Plans for the next seven days") },
  polls: { label: msg("Polls to decide"), hint: msg("Votes waiting for you or a final pick") },
  tasks: { label: msg("Tasks"), hint: msg("One-off tasks, soonest first") },
  chores: { label: msg("Chores"), hint: msg("Repeating jobs and whose turn it is") },
  shopping: { label: msg("Shopping"), hint: msg("What’s left to buy") },
  balances: { label: msg("Costs"), hint: msg("What you spent and where you stand") },
  together: { label: msg("Free Together link"), hint: msg("Ask anyone, no app needed") },
  shifts: { label: msg("Timeline"), hint: msg("Your week, and today hour by hour") },
  photos: { label: msg("Photo of the day"), hint: msg("One photo a day from each of you") },
  budget: { label: msg("Monthly budget"), hint: msg("What you share this month and who paid what") },
  reminders: { label: msg("Don’t forget"), hint: msg("Insurance, check-ups and papers, when it’s time") },
};

export type TodayLayout = CardLayout<Widget>;

/** Which default to start from. "none" = no shared space yet. */
export type LayoutKind = "couple" | "household" | "friends" | "none";

const D = (cards: Widget[]): TodayLayout => {
  const show = cards.filter((w) => WIDGETS.includes(w)), hidden = WIDGETS.filter((w) => !show.includes(w));
  return { order: [...show, ...hidden], hidden };
};

export const DEFAULT_LAYOUTS: Record<LayoutKind, TodayLayout> = {
  couple: D(["next", "day", "shifts", "reminders", "tonight", "budget", "photos", "upcoming", "polls", "tasks", "shopping", "balances"]),
  household: D(["next", "day", "shifts", "reminders", "chores", "shopping", "budget", "photos", "tasks", "upcoming", "balances"]),
  friends: D(["next", "day", "shifts", "reminders", "polls", "photos", "tonight", "upcoming", "balances", "together"]),
  none: D(["next", "day", "shifts", "reminders", "together", "upcoming", "tasks", "shopping", "balances"]),
};

/** couple → couple; household and family → household; friends, travel and custom → friends. */
export function layoutKindOf(kind: string | undefined): LayoutKind {
  if (!kind || kind === "personal") return "none";
  if (kind === "couple") return "couple";
  if (kind === "household" || kind === "family") return "household";
  return "friends";
}

/**
 * The space kind Today is arranged for: the space being looked at, else the
 * kind most of your shared spaces have (ties go to the oldest space).
 */
export function dominantKind(spaces: { id: string; kind: string; createdAt: number }[], activeId: string | null): LayoutKind {
  const active = activeId ? spaces.find((x) => x.id === activeId) : undefined;
  if (active && active.kind !== "personal") return layoutKindOf(active.kind);
  const shared = spaces.filter((x) => x.kind !== "personal").sort((a, b) => a.createdAt - b.createdAt);
  if (!shared.length) return "none";
  const count = new Map<LayoutKind, number>();
  for (const x of shared) { const k = layoutKindOf(x.kind); count.set(k, (count.get(k) ?? 0) + 1); }
  let best: LayoutKind = layoutKindOf(shared[0].kind);
  for (const [k, n] of count) if (n > (count.get(best) ?? 0)) best = k;
  return best;
}

/** New cards that start shown in a Today someone already arranged, placed after the first of these cards found. */
const SHOWN_WHEN_NEW: Partial<Record<Widget, readonly Widget[]>> = { budget: ["shifts", "next"], reminders: ["shifts", "next"] };

/** The cards whose rows for today "Today together" shows instead. */
const TAKES: readonly Widget[] = ["tasks", "chores", "shopping"];

const isWidget = (v: unknown): v is Widget => WIDGETS.includes(v as Widget);

/** Repair a stored layout: unknown ids dropped, duplicates removed, new widgets appended hidden. */
export function parseLayout(v: unknown): TodayLayout | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as { order?: unknown; hidden?: unknown };
  if (!Array.isArray(o.order)) return null;
  // "Today by hour" (hours) became part of the Timeline card (shifts): its place and visibility carry over.
  const given: unknown[] = o.order;
  const raw = given.map((x) => (x === "hours" && !given.includes("shifts") ? "shifts" : x));
  const order = [...new Set(raw.filter(isWidget))];
  const hiddenRaw = Array.isArray(o.hidden) ? o.hidden : [];
  const hidden = new Set(hiddenRaw.filter(isWidget));
  if (given.includes("hours")) {
    if (!hiddenRaw.includes("hours")) hidden.delete("shifts");
    else if (!given.includes("shifts")) hidden.add("shifts");
  }
  for (const w of WIDGETS) {
    if (order.includes(w)) continue;
    if (w === "day") {
      // Where the rows it takes over used to stand, or under the next time together, whichever comes first.
      const at = order.findIndex((x) => !hidden.has(x) && (x === "next" || TAKES.includes(x)));
      order.splice(at < 0 ? order.length : order[at] === "next" ? at + 1 : at, 0, w);
      if (at < 0) hidden.add(w);
      continue;
    }
    // A new card meant for most Todays joins an arranged Today shown, after its anchor card.
    const after = SHOWN_WHEN_NEW[w];
    if (after) {
      const at = after.map((a) => order.indexOf(a)).find((i) => i >= 0) ?? -1;
      order.splice(at + 1, 0, w);
      continue;
    }
    order.push(w); hidden.add(w);
  }
  return { order, hidden: order.filter((w) => hidden.has(w)) };
}

/**
 * The layout Today uses: the person's own if they arranged it, else the default
 * for their space kind with the older "Show on Today" switches still honoured.
 * `open`: cards with something in them, shown also where the default leaves them out: what you add, you see (WCW-259).
 */
export function effectiveLayout(saved: TodayLayout | null, kind: LayoutKind, legacyHidden: readonly string[] = [], work?: string | null, open: readonly Widget[] = []): TodayLayout {
  if (saved) return saved;
  let d = DEFAULT_LAYOUTS[kind];
  // Shift and night workers see their own week right under the next shared time.
  if (work === "shifts" || work === "nights") {
    const first = (["next", "day", "shifts"] as const).filter((w) => WIDGETS.includes(w));
    d = { order: [...first, ...d.order.filter((w) => !first.some((x) => x === w))], hidden: d.hidden.filter((w) => w !== "shifts") };
  }
  const hidden = [...new Set([...d.hidden.filter((w) => !open.includes(w)), ...legacyHidden.filter(isWidget)])];
  return { order: d.order, hidden: d.order.filter((w) => hidden.includes(w)) };
}

/** The same moves on any page of cards (./cardLayout.ts), under Today's own names. */
export { hideCard as hideWidget, moveShown, showCard as showWidget, visibleCards as visibleWidgets } from "./cardLayout";

/** Where a dragged card lands: how many other cards' centres it has passed. */
export function dropIndex(centres: number[], from: number, draggedCentre: number): number {
  let to = 0;
  centres.forEach((c, i) => { if (i !== from && c < draggedCentre) to++; });
  return to;
}
