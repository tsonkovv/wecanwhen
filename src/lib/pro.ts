/**
 * The one Pro check for personalised features (WCW-D67). Every screen that unlocks
 * something with Pro asks here, so a feature moves between Free and Pro by changing one
 * line in PRO_ONLY. Pro is bought per space (WCW-010); a person "has Pro" when any space
 * they're in has it. This is a hint for the UI only: the server re-checks every gated
 * write (private.space_is_pro), and the per-space member cap stays in store.addMember.
 *
 * Pro isn't on sale yet (NEXT_PUBLIC_BILLING_ENABLED), so a Pro-only feature is locked
 * for everyone until it is. NEXT_PUBLIC_PRO_PREVIEW=1 at build time unlocks all of them
 * (previews, end-to-end tests, or a founder choice to open them before sales start).
 */
import { isProSpace, useProSpaces } from "./proSpaces";
import { getState, ME, useAppState, type State } from "./store";

export type ProFeature =
  | "timeline-match" // free hour together on a time-of-day timeline (WCW-056)
  | "home-widgets" // arrange Today as widgets (WCW-057)
  | "smart-reminders" // reminders beyond the free calendar alarm (WCW-047 phase 2)
  | "todo-extras"; // detailed shared to-dos

/** true = needs Pro. Flip to false to make a feature free for everyone. */
export const PRO_ONLY: Record<ProFeature, boolean> = {
  "timeline-match": true,
  "home-widgets": true,
  "smart-reminders": true,
  "todo-extras": true,
};

export const PRO_PREVIEW = process.env.NEXT_PUBLIC_PRO_PREVIEW === "1";

/** Spaces this person is in (locally the signed-in person is always ME). */
const mySpaceIds = (s: Pick<State, "spaces">) => s.spaces.filter((x) => x.members.some((m) => m.id === ME)).map((x) => x.id);

/** True when any space this person is in has Pro. */
export function userHasPro(s: Pick<State, "spaces"> = getState(), isPro: (id: string) => boolean = isProSpace): boolean {
  return mySpaceIds(s).some(isPro);
}

/**
 * May this person use `feature`? With a space, that space's Pro counts (a group feature
 * unlocks for everyone in a Pro group); without one, any of their spaces does.
 */
export function canUse(feature: ProFeature, spaceId?: string, s: Pick<State, "spaces"> = getState(), isPro: (id: string) => boolean = isProSpace, preview = PRO_PREVIEW): boolean {
  if (!PRO_ONLY[feature] || preview) return true;
  return spaceId ? isPro(spaceId) || userHasPro(s, isPro) : userHasPro(s, isPro);
}

/** canUse as a hook: re-renders when the server reports a change in Pro. */
export function useCanUse(feature: ProFeature, spaceId?: string): boolean {
  const pro = useProSpaces();
  const s = useAppState();
  return canUse(feature, spaceId, s ?? { spaces: [] }, (id) => pro.has(id));
}
