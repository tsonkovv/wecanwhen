import { PRO_PREVIEW, useAnyPro, useHasPro } from "./pro";
import { useAppState } from "./store";

/** Arranging Today is a Pro extra (WCW-D64): on when any space this person is in has Pro (src/lib/pro.ts). */
export function useTodayPro(): boolean {
  const s = useAppState();
  return useAnyPro(s?.spaces.map((x) => x.id) ?? []);
}

/**
 * Pro for one space (WCW-077 monthly budget): that space has Pro or a running
 * trial. Thin wrapper over the one Pro check (src/lib/pro.ts).
 */
export function useSpacePro(spaceId: string | undefined): boolean {
  const has = useHasPro(spaceId);
  return PRO_PREVIEW || has;
}
