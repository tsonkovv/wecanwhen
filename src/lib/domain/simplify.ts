/**
 * Rules for the "Simplify ship-now" batch (WCW-185, WCW-D109). Display only: nothing
 * here changes stored data, and everything a space already uses stays visible
 * (grandfathered). The switch is src/lib/simplify.ts. No framework imports.
 */
import type { SpaceKind } from "./entitlements";

/** Item 5: a space "uses money" once it has a budget or a cost; only then does Today show the budget card. */
export function budgetInUse(
  s: { budgets: { spaceId: string; monthlyMinor: number }[]; expenses: { spaceId: string }[] },
  spaceId: string | undefined,
): boolean {
  if (!spaceId) return false;
  return s.budgets.some((b) => b.spaceId === spaceId && b.monthlyMinor > 0) || s.expenses.some((e) => e.spaceId === spaceId);
}

/**
 * Without Pro the budget card is only a lock, so Today never shows it: a cost on Free must not
 * bring an ad (WCW-216), and since the budget has its own tab, that is where what it adds is
 * said, once (WCW-226). With Pro it waits until the space uses money.
 */
export function budgetOnToday(s: Parameters<typeof budgetInUse>[0], spaceId: string | undefined, pro: boolean): boolean {
  return pro && budgetInUse(s, spaceId);
}

/** Item 5: the "Share a monthly budget too?" nudge waits for the first cost in that space. */
export function hasExpense(s: { expenses: { spaceId: string }[] }, spaceId: string | undefined): boolean {
  return !!spaceId && s.expenses.some((e) => e.spaceId === spaceId);
}

/**
 * Item 9: the kind of space someone came for, from the page that sent them
 * (`/app?for=couple` on the couples page and so on). Nothing preselected without one:
 * a blanket "Couple" would be wrong for a family that came for the grocery list.
 */
const ENTRY: Record<string, Exclude<SpaceKind, "personal" | "custom" | "travel">> = {
  couple: "couple",
  household: "household",
  home: "household",
  friends: "friends",
  family: "family",
  trip: "friends",
};
export type EntryKind = (typeof ENTRY)[keyof typeof ENTRY];
export function entryKindOf(value: string | null | undefined): EntryKind | null {
  const v = (value ?? "").trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ENTRY, v) ? ENTRY[v] : null;
}

/**
 * Item 7: Today shows one weekly card, not three. When more than one has something to
 * say, the most time-bound wins: a plan that just passed ("Did it happen?"), then last
 * month's recap (first week of a month only, once), then the weekly minute (back next
 * visit or next week). Each keeps its own data and counting.
 */
export type WeeklyPart = "kept" | "minute" | "recap";
export const WEEKLY_ORDER: readonly WeeklyPart[] = ["kept", "recap", "minute"];
export function weeklyQueue(has: Record<WeeklyPart, boolean>): WeeklyPart[] {
  return WEEKLY_ORDER.filter((p) => has[p]);
}

/**
 * Item 7, shift workers: a rota week doesn't end on Sunday, so for someone who said they
 * work shifts or nights the weekly minute waits for their first open of the week (Sunday
 * through Saturday) instead of Sunday only. Returns the Sunday that starts `today`'s week.
 */
export function weekSunday(today: string, weekday: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d - weekday));
  return t.toISOString().slice(0, 10);
}
