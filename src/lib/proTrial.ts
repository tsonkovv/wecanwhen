/**
 * Pro experiment state per space, as the server reported it (WCW-060).
 * In memory only, never stored: like proSpaces.ts, the server decides and
 * re-checks every Pro write, so a stale value can at most show the wrong hint.
 * Filled by src/lib/cloud/proExperiment.ts; empty without an account or while
 * the experiment is off.
 */
import { useMemo, useSyncExternalStore } from "react";
import { useProSpaces } from "./proSpaces";
import { trialActive, type ProExperimentState } from "./domain/proExperiment";

let states: ReadonlyMap<string, ProExperimentState> = new Map();
let trialIds: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function recompute(now = Date.now()) {
  trialIds = new Set([...states.values()].filter((s) => trialActive(s, now)).map((s) => s.space_id));
}

export function setExperimentState(s: ProExperimentState) {
  const m = new Map(states);
  m.set(s.space_id, s);
  states = m;
  recompute();
  listeners.forEach((l) => l());
}

export function experimentState(spaceId: string): ProExperimentState | undefined {
  return states.get(spaceId);
}

/** True while a free trial runs for this space. The shared Pro check ORs this with isProSpace (T-039). */
export function isTrialSpace(id: string): boolean {
  return trialActive(states.get(id), Date.now());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_MAP: ReadonlyMap<string, ProExperimentState> = new Map();

export function useTrialSpaces(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => trialIds, () => EMPTY_SET);
}

export function useExperimentStates(): ReadonlyMap<string, ProExperimentState> {
  return useSyncExternalStore(subscribe, () => states, () => EMPTY_MAP);
}

/** Tests only. */
export function resetProTrial() {
  states = new Map();
  trialIds = new Set();
}

/**
 * Spaces that have Pro right now: paid (proSpaces.ts) or a running free trial.
 * The client half of private.space_entitled() (WCW-065). Display only; the
 * server re-checks every Pro write.
 */
export function useEntitledSpaces(): ReadonlySet<string> {
  const pro = useProSpaces();
  const trial = useTrialSpaces();
  return useMemo(() => (trial.size ? new Set([...pro, ...trial]) : pro), [pro, trial]);
}
