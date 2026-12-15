import { useProSpaces } from "./proSpaces";
import { useAppState } from "./store";

/**
 * Arranging Today is a Pro extra (WCW-D64): on when any space this person is in
 * has Pro, as the server reported it (src/lib/proSpaces.ts). Display only:
 * nothing shared depends on it. Swap for the single Pro check (brain T-039)
 * once that lands. NEXT_PUBLIC_PRO_PREVIEW=1 at build time unlocks it for
 * previews and end-to-end tests.
 */
export const PRO_PREVIEW = process.env.NEXT_PUBLIC_PRO_PREVIEW === "1";

export function useTodayPro(): boolean {
  const pro = useProSpaces();
  const s = useAppState();
  return PRO_PREVIEW || !!s?.spaces.some((x) => pro.has(x.id));
}
