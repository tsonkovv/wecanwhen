import { useProSpaces } from "./proSpaces";
import { useTrialSpaces } from "./proTrial";
import { useAppState } from "./store";

/**
 * Arranging Today is a Pro extra (WCW-D64): on when any space this person is in
 * has Pro or a running Pro trial, as the server reported it (proSpaces.ts,
 * proTrial.ts). Display only: nothing shared depends on it. Swap for the single
 * Pro check (brain T-039) once that lands. NEXT_PUBLIC_PRO_PREVIEW=1 at build
 * time unlocks it for previews and end-to-end tests.
 */
export const PRO_PREVIEW = process.env.NEXT_PUBLIC_PRO_PREVIEW === "1";

export function useTodayPro(): boolean {
  const pro = useProSpaces();
  const trial = useTrialSpaces();
  const s = useAppState();
  return PRO_PREVIEW || !!s?.spaces.some((x) => pro.has(x.id) || trial.has(x.id));
}

/**
 * Pro for one space (WCW-077 monthly budget): that space has Pro or a running
 * trial. Same sources and preview switch as useTodayPro.
 */
export function useSpacePro(spaceId: string | undefined): boolean {
  const pro = useProSpaces();
  const trial = useTrialSpaces();
  return PRO_PREVIEW || (!!spaceId && (pro.has(spaceId) || trial.has(spaceId)));
}
