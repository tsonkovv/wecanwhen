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

import { msg } from "./i18n/msg";

export const WIDGETS = [
  "next", "tonight", "upcoming", "polls", "tasks", "chores", "shopping", "balances", "together", "shifts", "photos", "budget", "reminders",
] as const;
export type Widget = (typeof WIDGETS)[number];

export const WIDGET_META: Record<Widget, { label: string; hint: string }> = {
  next: { label: msg("Next shared time"), hint: msg("Your next confirmed time together") },
  tonight: { label: msg("Who’s free tonight"), hint: msg("Who has marked this evening free") },
  upcoming: { label: msg("Coming up this week"), hint: msg("Plans for the next seven days") },
  polls: { label: msg("Polls to decide"), hint: msg("Votes waiting for you or a final pick") },
  tasks: { label: msg("To do"), hint: msg("One-off tasks, soonest first") },
  chores: { label: msg("Chores"), hint: msg("Repeating jobs and whose turn it is") },
  shopping: { label: msg("Shopping"), hint: msg("What’s left to buy") },
  balances: { label: msg("Costs"), hint: msg("What you spent and where you stand") },
  together: { label: msg("Free Together link"), hint: msg("Ask anyone, no app needed") },
  shifts: { label: msg("Timeline"), hint: msg("Your week, and today hour by hour") },
  photos: { label: msg("Photo of the day"), hint: msg("One photo a day from each of you") },
  budget: { label: msg("Monthly budget"), hint: msg("What you share this month and who paid what") },
  reminders: { label: msg("Don’t forget"), hint: msg("Insurance, check-ups and papers, when it’s time") },
};

export interface TodayLayout { order: Widget[]; hidden: Widget[] }

/** Which default to start from. "none" = no shared space yet. */
export type LayoutKind = "couple" | "household" | "friends" | "none";

const D = (show: Widget[]): TodayLayout => ({ order: [...show, ...WIDGETS.filter((w) => !show.includes(w))], hidden: WIDGETS.filter((w) => !show.includes(w)) });

export const DEFAULT_LAYOUTS: Record<LayoutKind, TodayLayout> = {
  couple: D(["next", "shifts", "reminders", "tonight", "budget", "photos", "upcoming", "polls", "tasks", "shopping", "balances"]),
  household: D(["next", "shifts", "reminders", "chores", "shopping", "budget", "photos", "tasks", "upcoming", "balances"]),
  friends: D(["next", "shifts", "reminders", "polls", "photos", "tonight", "upcoming", "balances", "together"]),
  none: D(["next", "shifts", "reminders", "together", "upcoming", "tasks", "shopping", "balances"]),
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
 */
export function effectiveLayout(saved: TodayLayout | null, kind: LayoutKind, legacyHidden: readonly string[] = [], work?: string | null): TodayLayout {
  if (saved) return saved;
  let d = DEFAULT_LAYOUTS[kind];
  // Shift and night workers see their own week right under the next shared time.
  if (work === "shifts" || work === "nights") {
    const rest = d.order.filter((w) => w !== "next" && w !== "shifts");
    d = { order: ["next", "shifts", ...rest], hidden: d.hidden.filter((w) => w !== "shifts") };
  }
  const hidden = [...new Set([...d.hidden, ...legacyHidden.filter(isWidget)])];
  return { order: d.order, hidden: d.order.filter((w) => hidden.includes(w)) };
}

/** Widgets to draw, in order, minus hidden ones and those whose feature is off. */
export function visibleWidgets(l: TodayLayout, unavailable: readonly Widget[] = []): Widget[] {
  return l.order.filter((w) => !l.hidden.includes(w) && !unavailable.includes(w));
}

/** Move a shown card from one position to another among the shown cards. */
export function moveShown(l: TodayLayout, shown: Widget[], from: number, to: number): TodayLayout {
  if (from === to || from < 0 || to < 0 || from >= shown.length || to >= shown.length) return l;
  const next = [...shown];
  const [w] = next.splice(from, 1);
  next.splice(to, 0, w);
  // Rebuild the full order: shown cards in their new order, the rest after them as they were.
  const rest = l.order.filter((x) => !next.includes(x));
  return { order: [...next, ...rest], hidden: l.hidden };
}

export function hideWidget(l: TodayLayout, w: Widget): TodayLayout {
  return l.hidden.includes(w) ? l : { order: l.order, hidden: [...l.hidden, w] };
}

/** Show a card again, at the bottom of the shown ones. */
export function showWidget(l: TodayLayout, w: Widget): TodayLayout {
  if (!l.hidden.includes(w)) return l;
  const shown = l.order.filter((x) => !l.hidden.includes(x));
  const rest = l.order.filter((x) => l.hidden.includes(x) && x !== w);
  return { order: [...shown, w, ...rest], hidden: l.hidden.filter((x) => x !== w) };
}

/** Where a dragged card lands: how many other cards' centres it has passed. */
export function dropIndex(centres: number[], from: number, draggedCentre: number): number {
  let to = 0;
  centres.forEach((c, i) => { if (i !== from && c < draggedCentre) to++; });
  return to;
}
