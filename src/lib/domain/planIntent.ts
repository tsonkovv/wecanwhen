/**
 * Plan intent (WCW-184, WCW-D108, Muse P0-2): the plan someone tapped on the
 * pricing section survives sign-up, setup and the Pro page, so the price they
 * chose is the price they see before paying. The plan travels in the link
 * (`?plan=`) and, for the rest of the tab only, as one word in sessionStorage
 * (lib/planIntent.ts). Nothing about the person is kept. No framework imports.
 */

/** What a pricing button can ask for. "annual" becomes the founding yearly price while that is open. */
export const PLAN_INTENTS = ["free", "monthly", "annual", "lifetime"] as const;
export type PlanIntent = (typeof PLAN_INTENTS)[number];
export type PaidIntent = Exclude<PlanIntent, "free">;

export const isPlanIntent = (v: unknown): v is PlanIntent => typeof v === "string" && (PLAN_INTENTS as readonly string[]).includes(v);
export const isPaidIntent = (v: unknown): v is PaidIntent => isPlanIntent(v) && v !== "free";

/**
 * The plan a link asks for. `foundingAnnual` / `founding` are read as "annual":
 * the Pro page sells the founding yearly price whenever it is open, so the two
 * can't disagree. Anything else is ignored.
 */
export function intentFromSearch(search: string): PlanIntent | null {
  const v = new URLSearchParams(search).get("plan");
  if (v === "foundingAnnual" || v === "founding") return "annual";
  return isPlanIntent(v) ? v : null;
}

/** The Pro page link that carries a paid plan. */
export const proHref = (plan: PaidIntent): string => `/app/pro?plan=${plan}`;

/** The one aggregate counter step for a plan picked on the pricing section (togetherSteps.ts). */
export function planStep(plan: PlanIntent): "plan_free" | "plan_monthly" | "plan_annual" | "plan_lifetime" {
  return `plan_${plan}` as const;
}

/** What the plan is called on the gate and at checkout, given what the server says is open. */
export type IntentLabel = "foundingLifetime" | "foundingAnnual" | "proAnnual" | "proMonthly";
export function intentLabel(plan: PaidIntent, foundingAnnualOpen: boolean): IntentLabel {
  if (plan === "lifetime") return "foundingLifetime";
  if (plan === "monthly") return "proMonthly";
  return foundingAnnualOpen ? "foundingAnnual" : "proAnnual";
}
