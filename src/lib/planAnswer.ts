/**
 * One answer to "Did it happen?" for everybody in the space (WCW-261). What was said is read from the history that syncs
 * (./domain/planAnswers.ts), over this phone's own notes from before; everything that counts weeks, months or points reads it
 * here. With the switch off this is the phone's own notes and nothing else.
 */
import { cloudEnabled } from "./cloud/client";
import { isoFromMs } from "./dates";
import { planToAsk, sameWeek, type KeptAnswer, type KeptLog } from "./domain/kept";
import { othersHere } from "./domain/people";
import { keptLogWith } from "./domain/planAnswers";
import { TOGETHER_SCORE } from "./domain/scoreFlag";
import { dropKept, loadKept, loadSkipped, saveKept } from "./kept";
import { callOffPro } from "./proTriggers";
import { actions, getState, ME, type CalEvent, type State } from "./store";

export const keptLog = (s: Pick<State, "activity" | "events">): KeptLog =>
  TOGETHER_SCORE ? keptLogWith(loadKept(), s.activity, s.events, isoFromMs) : loadKept();

type Plan = Pick<CalEvent, "id" | "start">;

/** Says how a plan went, and gives back what is known now. The phone keeps its own note too: without the switch that is all there is. */
export function answerPlan(plan: Plan, a: KeptAnswer): KeptLog {
  const day = isoFromMs(plan.start), was = loadKept()[plan.id];
  // Noted here alone, before answers were everybody's, and the plan has moved on since: that week keeps its evening.
  if (TOGETHER_SCORE && was && was.day < day && !sameWeek(was.day, day) && !getState()?.activity.some((l) => l.list === "plans" && l.itemId === plan.id && l.by === ME)) saveKept(`${plan.id}|${was.day}`, was.a, was.day);
  const mine = saveKept(plan.id, a, day);
  if (a !== "kept") callOffPro("kept");
  if (!TOGETHER_SCORE) return mine;
  actions.sayPlan(plan.id, a);
  return keptLog(getState()!);
}

/** The last answer was a slip: what was said `before` it stands again, or nothing. */
export function takeBackPlan(plan: Plan, before?: KeptAnswer): KeptLog {
  if (before) return answerPlan(plan, before);
  dropKept(plan.id);
  callOffPro("kept");
  if (TOGETHER_SCORE) actions.sayPlan(plan.id, "reopened");
  return keptLog(getState()!);
}

/**
 * The shared plan that just passed and hasn't been answered yet, or null. `where`: only in these spaces. With the switch on an
 * answer that only this phone has a note about, from before, is asked for once more: then everybody has it, and it counts.
 * Where nobody has joined there is no everybody, and the note is the answer.
 */
export function keptPlanFor(s: State, now: number, where: (spaceId: string) => boolean = () => true, canJoin = cloudEnabled): CalEvent | null {
  const shared = new Set(s.spaces.filter((sp) => sp.members.some((m) => m.id !== ME) && where(sp.id)).map((sp) => sp.id));
  if (!TOGETHER_SCORE) return planToAsk(s.events, shared, loadKept(), now, loadSkipped());
  const alone = new Set(s.spaces.filter((sp) => !othersHere(sp, canJoin).size).map((sp) => sp.id)), noted = loadKept();
  // I said I can't come: how it was is for the others to say.
  const plans = s.events.filter((e) => e.rsvp?.[ME] !== "no" && !(alone.has(e.spaceId) && (noted[e.id]?.day ?? "") >= isoFromMs(e.start)));
  return planToAsk(plans, shared, keptLogWith({}, s.activity, s.events, isoFromMs), now, loadSkipped());
}
