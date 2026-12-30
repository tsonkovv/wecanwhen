/**
 * Another time I offered for a plan, while several have to say yes to it (WCW-260): the last yes moves the plan. Two that
 * cross on their way each see the other one still quiet, and when the last quiet one leaves nobody is the last. Then the
 * phone that asked moves it, and only once: after that the plan is where people put it. On this device only.
 */
import { noteOffers, readOffers, type Hours } from "./askSeen";
import { cloudEnabled } from "./cloud/client";
import { isAgreed, whoDecides, withTaken, type AskWhy } from "./domain/asks";
import { canAnswer } from "./domain/people";
import { changePlan } from "./savePlan";
import { actions, getState, ME, type CalEvent, type State } from "./store";

const isAt = (e: Hours, w: Hours) => e.start === w.start && e.end === w.end;

/** Asks the others about another time for a plan. Returns the question's id. */
export function offerTime(e: CalEvent, to: Hours, why?: AskWhy, canJoin = cloudEnabled): string {
  const s = getState(), sp = s.spaces.find((x) => x.id === e.spaceId), others = (sp?.members ?? []).filter((m) => m.id !== ME && canAnswer(sp, m.id, canJoin)).map((m) => m.id);
  const id = actions.ask({ spaceId: e.spaceId, kind: "event", items: [e.id], start: to.start, end: to.end, ...(why ? { why } : {}) });
  if (whoDecides(s, e.id, ME, others).length > 1) noteOffers({ ...readOffers(), [id]: { was: { start: e.start, end: e.end }, to: { start: to.start, end: to.end } } });
  return id;
}

/** Moves what all of them have agreed to and nobody's phone has moved. */
export function settleOffers(s: State, now: number, canJoin = cloudEnabled) {
  for (const [id, { was, to }] of Object.entries(readOffers())) {
    const ask = s.asks.find((a) => a.id === id), e = ask && s.events.find((x) => x.id === ask.items[0]);
    const isOver = to.start <= now || (!!e && !isAt(e, was)), isDue = !isOver && !!ask && !!e && isAgreed(s, ask, now, canJoin);
    if (!isOver && !isDue) continue;
    // Not again, whatever becomes of the plan from here on.
    const { [id]: _done, ...left } = readOffers();
    void _done;
    noteOffers(left);
    if (!isDue) continue;
    changePlan(e!, { ...e!, ...to });
    const at = getState().events.find((x) => x.id === e!.id), [all] = at ? withTaken([at], [ask!]) : [];
    if (all && all !== at) actions.put("events", all);
  }
}
