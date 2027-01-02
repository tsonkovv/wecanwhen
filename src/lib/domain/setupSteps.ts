/**
 * "Your setup" on the You screen (WCW-116, brain T-056): a few things that make
 * the app work better for you, each one ticked off with a small payoff the first
 * time this device sees it done. The card leaves once everything is done.
 * Pure: no framework imports. The record of what was already celebrated lives
 * on the device (src/lib/setupSeen.ts), like the tips.
 */

export type SetupStepId = "picture" | "invite" | "alerts" | "home";

export type SetupFacts = {
  /** A drawn picture is chosen (WCW-107). */
  picture: boolean;
  /** Someone else is in one of your shared spaces. */
  invited: boolean;
  /** Push alerts are on; null while still checking, undefined where alerts don't exist (no accounts). */
  alerts?: boolean | null;
  /** Opened from the Home Screen. */
  standalone: boolean;
};

export type SetupStep = { id: SetupStepId; done: boolean; href: string };

/** The steps that apply here, in the order they're shown. */
export function setupSteps(f: SetupFacts): SetupStep[] {
  const steps: SetupStep[] = [
    { id: "picture", done: f.picture, href: "/app/settings?show=picture" },
    { id: "invite", done: f.invited, href: "/app/spaces" },
  ];
  if (f.alerts !== undefined) steps.push({ id: "alerts", done: f.alerts === true, href: "/app/notifications" });
  steps.push({ id: "home", done: f.standalone, href: "/app/install" });
  return steps;
}

/**
 * Steps done now that this device hasn't celebrated yet. On the very first look
 * (nothing recorded) nothing is new: what was already done before the card
 * existed is shown ticked, without a payoff for something the person didn't just do.
 */
export function newlyDone(steps: SetupStep[], seen: readonly SetupStepId[] | null): SetupStepId[] {
  if (seen === null) return [];
  return steps.filter((s) => s.done && !seen.includes(s.id)).map((s) => s.id);
}

/** Everything that applies is done. */
export const allDone = (steps: SetupStep[]) => steps.length > 0 && steps.every((s) => s.done);

/** Parses the device record; anything unreadable counts as "never looked". */
export function parseSeen(raw: string | null): { seen: SetupStepId[] | null; finished: boolean } {
  if (!raw) return { seen: null, finished: false };
  try {
    const o = JSON.parse(raw) as { seen?: unknown; finished?: unknown };
    const ids: SetupStepId[] = ["picture", "invite", "alerts", "home"];
    const seen = Array.isArray(o.seen) ? o.seen.filter((x): x is SetupStepId => ids.includes(x as SetupStepId)) : [];
    return { seen, finished: o.finished === true };
  } catch {
    return { seen: null, finished: false };
  }
}
