/**
 * The one Pro check (brain T-039, WCW-074). Every Pro-gated feature asks here,
 * so paid Pro, the free 7-day trial and previews never disagree.
 *
 * Pro is per space (WCW-D22): a space has Pro while it is paid (proSpaces.ts,
 * from the billing session) or its free trial runs (proTrial.ts). This is the
 * client half of private.space_entitled() (WCW-065). Display only: the server
 * re-checks every Pro write, so a stale value can at most show the wrong hint.
 *
 * Counting owned Free spaces stays paid-only (store.ts ownedFree), as on the server.
 * NEXT_PUBLIC_PRO_PREVIEW=1 at build time unlocks every Pro gate for previews and
 * end-to-end tests; release builds never set it.
 */
import { useMemo } from "react";
import { isProSpace, useProSpaces } from "./proSpaces";
import { isTrialSpace, useTrialSpaces } from "./proTrial";

export const PRO_PREVIEW = process.env.NEXT_PUBLIC_PRO_PREVIEW === "1";

/** This space has Pro now: paid or a running free trial. Outside React (store, tests). */
export function hasPro(spaceId: string | null | undefined): boolean {
  return !!spaceId && (isProSpace(spaceId) || isTrialSpace(spaceId));
}

/** Spaces that have Pro now (paid or trial). */
export function useEntitledSpaces(): ReadonlySet<string> {
  const pro = useProSpaces();
  const trial = useTrialSpaces();
  return useMemo(() => (trial.size ? new Set([...pro, ...trial]) : pro), [pro, trial]);
}

/** This space has Pro now. Without preview: what the space page says (Free or Pro). */
export function useHasPro(spaceId: string | null | undefined): boolean {
  const entitled = useEntitledSpaces();
  return !!spaceId && entitled.has(spaceId);
}

/**
 * A personal Pro extra is on: any space this person is in has Pro, or preview.
 * For features that belong to the person, not one space (Arrange Today, Pro alerts, to-do details).
 */
export function useAnyPro(spaceIds: readonly string[]): boolean {
  const entitled = useEntitledSpaces();
  return PRO_PREVIEW || spaceIds.some((id) => entitled.has(id));
}
