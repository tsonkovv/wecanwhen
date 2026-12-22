"use client";
/** WeCanEat (WCW-212) between the pure rules (domain/meals.ts) and the screens: words, days, counting. */
import { weekPlan } from "./plan";
import { addDays, atLocal, isoFromMs, startOfWeek } from "./dates";
import { DISHES, dinnerSlot, FOODS, normName, type Ingredient, type Meal, type MealTemplate } from "./domain/meals";
import { MEAL_COUNT_ON } from "./domain/mealFlag";
import type { MealEvent } from "./domain/posthog";
import { analyticsConsent, trackEvent } from "./posthog";
import { setPrefs, weekStartDay } from "./prefs";
import { tr } from "./i18n";
import type { Space, State } from "./store";

export const foodName = (i: Ingredient): string => (i.k && FOODS[i.k] ? tr(FOODS[i.k].name) : i.name);
/** Ingredient names in the app's language → the table, so "potatoes" typed by hand is understood. */
export const knownFoods = (): Map<string, string> => new Map(Object.entries(FOODS).map(([k, x]) => [normName(tr(x.name)), k]));

export interface MealChoice { source: string; title: string; ingredients: Ingredient[]; method?: string; own?: MealTemplate }
export const builtIn = (): MealChoice[] => DISHES.map((d) => ({ source: d.id, title: tr(d.title), method: tr(d.method), ingredients: d.ingredients.map((i) => ({ ...i, name: foodName(i) })) }));
export const ownMeals = (s: State, spaceId: string): MealChoice[] =>
  s.mealTemplates.filter((t) => t.spaceId === spaceId).sort((a, b) => a.title.localeCompare(b.title)).map((t) => ({ source: t.id, title: t.title, method: t.method, ingredients: t.ingredients, own: t }));
export const methodOf = (s: State, m: Meal): string | undefined => {
  const d = DISHES.find((x) => x.id === m.source);
  return d ? tr(d.method) : s.mealTemplates.find((t) => t.id === m.source)?.method;
};

/** The meal's day: where its plan is now, so moving the plan moves the dinner. */
export function mealDay(s: State, m: Meal): string {
  const e = m.eventId ? s.events.find((x) => x.id === m.eventId) : undefined;
  return e ? isoFromMs(e.start) : m.date;
}
export const mealsBetween = (s: State, spaceId: string, from: string, to: string): Meal[] =>
  s.meals.filter((m) => m.spaceId === spaceId).filter((m) => { const d = mealDay(s, m); return d >= from && d <= to; });
/** Meals in the calendar week of a day (for the Free limit, when that is on). */
export const plannedInWeek = (s: State, spaceId: string, date: string): number => {
  const first = startOfWeek(date, weekStartDay());
  return mealsBetween(s, spaceId, first, addDays(first, 6)).length;
};

/** Evenings everyone said they are free, by day: 17:00 to 22:00, an hour or more. */
export function freeEvenings(s: State, space: Space, week: string): Map<string, { start: number; end: number }> {
  const out = new Map<string, { start: number; end: number }>();
  for (const d of weekPlan(s, space, week, 1)) {
    const slot = dinnerSlot(d.windows, atLocal(d.date, "17:00"), atLocal(d.date, "22:00"));
    if (slot) out.set(d.date, slot);
  }
  return out;
}

/* ---------------- on, off, counting ---------------- */

const ONCE = "wcw-meals-counted";
/** Mirrored to PostHog only after an analytics yes; nothing about the meal goes along. */
export function countMeal(event: MealEvent): void {
  if (!MEAL_COUNT_ON) return;
  if (event === "meals_offered" || event === "meals_enabled") {
    try {
      const seen = (localStorage.getItem(ONCE) ?? "").split(",");
      if (seen.includes(event)) return;
      localStorage.setItem(ONCE, [...seen, event].filter(Boolean).join(","));
    } catch { return; }
  }
  trackEvent(event);
}
export function enableMeals(): void {
  setPrefs({ meals: true });
  countMeal("meals_enabled");
}
/** Someone who said yes to counting hears what Meals adds before turning it on. */
export const mealCountNote = (): string =>
  MEAL_COUNT_ON && analyticsConsent() === "yes" ? tr("Your yes to anonymous counting also covers: meal planned, list made, cooked. Never which meal.") : "";
