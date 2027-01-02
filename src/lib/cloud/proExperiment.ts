"use client";
/**
 * Browser side of the paywall vs trial experiment (WCW-060 / WCW-D68).
 * Off unless NEXT_PUBLIC_PRO_EXPERIMENT=true at build time AND the server
 * switch (private.pro_experiment.enabled) is on. Only signed-in members of a
 * shared space take part: the server assigns the variant and owns the trial
 * clock. Nothing is written to cookies or storage.
 */
import { useEffect, useState } from "react";
import { parseExperimentState, type ProExperimentState, type ProStep, type ProVariant } from "@/lib/domain/proExperiment";
import type { CheckoutMoment } from "@/lib/domain/proCheckout";
import { experimentState, setExperimentState, useExperimentStates } from "@/lib/proTrial";
import { useAccount } from "./auth";
import { cloud } from "./client";

// Static property access is required for Next.js to inline NEXT_PUBLIC_ values.
export const proExperimentBuildFlag = process.env.NEXT_PUBLIC_PRO_EXPERIMENT === "true";

export async function loadExperimentState(spaceId: string): Promise<ProExperimentState | null> {
  const c = await cloud();
  if (!c) return null;
  const { data, error } = await c.rpc("pro_experiment_state", { p_space: spaceId });
  if (error) return null;
  const s = parseExperimentState(data);
  if (s) setExperimentState(s);
  return s;
}

export async function startTrial(spaceId: string): Promise<ProExperimentState> {
  const c = await cloud();
  if (!c) throw new Error("Sign in to start the trial.");
  const { data, error } = await c.rpc("start_space_trial", { p_space: spaceId });
  if (error) throw new Error(error.message || "The trial could not start. Please try again.");
  const s = parseExperimentState(data);
  if (!s) throw new Error("The trial could not start. Please try again.");
  setExperimentState(s);
  return s;
}

const counted = new Set<string>();
/** Fire-and-forget, once per variant and step per page load. Failures are ignored. */
export function countProStep(variant: ProVariant | null | undefined, step: ProStep): void {
  if (!proExperimentBuildFlag || !variant) return;
  const key = `${variant}:${step}`;
  if (counted.has(key)) return;
  counted.add(key);
  cloud()
    ?.then((c) => c.rpc("count_pro_step", { p_variant: variant, p_step: step }))
    .then(undefined, () => {});
}

/**
 * Experiment state for one space, read once per space per page load.
 * Returns null while off, signed out, loading, or for a local-only space.
 */
export function useProExperiment(spaceId: string | null | undefined): {
  state: ProExperimentState | null;
  /** The server has answered (or there is nobody to ask): from now on the state doesn't change by itself. */
  asked: boolean;
} {
  const { ready, session } = useAccount();
  const states = useExperimentStates();
  const [tried, setTried] = useState<string | null>(null);
  const [answered, setAnswered] = useState<string | null>(null);
  const uid = session?.user.id ?? null;

  useEffect(() => {
    if (!proExperimentBuildFlag || !ready || !uid || !spaceId || tried === spaceId || experimentState(spaceId)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mark the read once per space; the result lands in the shared store
    setTried(spaceId);
    loadExperimentState(spaceId).catch(() => {}).then(() => setAnswered(spaceId));
  }, [ready, uid, spaceId, tried]);

  const state = proExperimentBuildFlag && spaceId ? (states.get(spaceId) ?? null) : null;
  const asked = !proExperimentBuildFlag || !spaceId || !!state || (ready && !uid) || answered === spaceId;
  return { state: state?.enabled || state?.trial ? state : null, asked };
}

/**
 * WCW-142: one opened checkout for this space, counted under the moment that
 * brought the person to the Pro page (`?from=`), "exit" for the exit offer,
 * or "direct". Fire-and-forget; failures are ignored. Aggregate only.
 */
export function countCheckoutOpened(spaceId: string, moment: CheckoutMoment): void {
  if (!spaceId) return;
  cloud()
    ?.then((c) => c.rpc("count_checkout_opened", { p_space: spaceId, p_moment: moment }))
    .then(undefined, () => {});
}
