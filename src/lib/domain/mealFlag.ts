/**
 * WeCanEat switches (WCW-212, WCW-D127). No framework imports.
 *
 * NEXT_PUBLIC_WECANEAT=beta shows the module; anything else (the default, so every release build
 * until the founder says otherwise) hides every way in. Meals already saved stay where they are.
 * Kill = clear the repository variable and release again.
 */
export const mealsOn = (flag: string | undefined = process.env.NEXT_PUBLIC_WECANEAT): boolean => (flag ?? "").trim().toLowerCase() === "beta";
export const MEALS = mealsOn();

/**
 * "Free: 3 meals a week, Pro: no limit, and your own meals". A pricing change, so it is built but OFF
 * until Plamen says yes (a decision record plus this line). While off, the beta has no limit.
 */
export const MEAL_LIMIT_ON: boolean = false;
export const FREE_MEALS_PER_WEEK = 3;

/**
 * Counting (meal_planned, list_generated, cooked, and the two the kill rule needs: meals_offered,
 * meals_enabled). Goes to PostHog only after a person's analytics yes. It changes what the privacy
 * page and the consent card promise ("seven steps"), so it is OFF until Plamen approves that text.
 * The privacy paragraph follows this switch; the consent card's "seven steps" must be reworded with it.
 */
const COUNT_APPROVED: boolean = false;
export const MEAL_COUNT_ON: boolean = MEALS && (COUNT_APPROVED || process.env.NEXT_PUBLIC_POSTHOG_PREVIEW === "1");

export type MealGate = { allowed: true } | { allowed: false; reason: "week_full" | "own_meals" };

/** May this space plan one more meal in a week that already has `planned`? */
export function canPlanMeal(planned: number, pro: boolean, limitOn: boolean = MEAL_LIMIT_ON): MealGate {
  return !limitOn || pro || planned < FREE_MEALS_PER_WEEK ? { allowed: true } : { allowed: false, reason: "week_full" };
}
/** May this space write its own meals (templates)? */
export function canSaveOwnMeal(pro: boolean, limitOn: boolean = MEAL_LIMIT_ON): MealGate {
  return !limitOn || pro ? { allowed: true } : { allowed: false, reason: "own_meals" };
}
