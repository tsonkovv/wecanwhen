/**
 * Sunday minute (WCW-160, App v2 brief): an opt-in weekly check. On Sundays Today
 * offers it once; with a yes, each Sunday it asks you to pick one plan for the
 * coming week, and steps aside once there is one. No framework imports.
 */
export type SundayStep = "offer" | "pick" | "set" | null;

export function sundayStep(o: { today: string; weekday: number; pref: boolean | null; done: string | null; hasCompany: boolean; plansAhead: number }): SundayStep {
  if (o.weekday !== 0 || !o.hasCompany || o.done === o.today || o.pref === false) return null;
  if (o.pref === null) return "offer";
  return o.plansAhead > 0 ? "set" : "pick";
}

/** Plans in shared spaces from tomorrow (Monday) through the next Sunday. */
export function plansAhead<P extends { spaceId: string; start: number }>(plans: P[], shared: Set<string>, from: number, days = 7): P[] {
  const to = from + days * 86_400_000;
  return plans.filter((p) => shared.has(p.spaceId) && p.start >= from && p.start < to).sort((a, b) => a.start - b.start);
}
