/**
 * One tap for an answer (Wave 1, slice 1, WCW-259): what yes, change and no do to the thing itself. The answer goes where
 * such an answer lives already (a plan's "who's in", a poll's vote, whose task it is), and only the rest on the ask. Each
 * gives its own Undo. Everybody answers for themselves alone (WCW-256).
 */
import type { AskView } from "./domain/asks";
import { splitByWeights } from "./domain/money";
import { clean } from "./domain/taskDetails";
import { changePlan } from "./savePlan";
import { actions, getState, ME, parseQty, type State, type Task } from "./store";

export interface Answered {
  undo: () => void;
  /** Somebody deleted it meanwhile: nothing was changed. */
  gone?: boolean;
}
/** What "change" says, for each kind of thing. */
export type Change = { start: number; end: number } | { day: string } | { items: string } | { answer: string; time?: { start: number; end: number } } | { minor: number };

const GONE: Answered = { undo: () => {}, gone: true };
const both = (...steps: (() => void)[]) => () => steps.forEach((x) => x());
const find = <T extends { id: string }>(xs: readonly T[], id: string) => xs.find((x) => x.id === id);

/** Marks my answer on the ask itself. */
function mark(v: AskView, a: "yes" | "change" | "no"): () => void {
  actions.answerAsk(v.ask.id, a);
  return () => actions.answerAsk(v.ask.id, null);
}

/** `option`: which answer of a poll. */
export function sayYes(s: State, v: AskView, option?: string): Answered {
  const id = v.ask.items[0];
  switch (v.ask.kind) {
    case "event": {
      const e = find(s.events, id);
      if (!e) return GONE;
      if (!v.ask.start || !v.ask.end) return answerPlan(id, e.rsvp?.[ME], "going");
      changePlan(e, { ...e, allDay: false, start: v.ask.start, end: v.ask.end });
      // The same answer twice takes it back, and mine may have come along with the plan.
      if (find(getState().events, id)?.rsvp?.[ME] !== "going") actions.answerEvent(id, "going");
      return { undo: both(() => actions.put("events", e), mark(v, "yes")) };
    }
    case "task": {
      const t = find(s.tasks, id);
      if (!t) return GONE;
      actions.putTask({ ...t, assignee: ME });
      return { undo: both(() => actions.putTask(t), mark(v, "yes")) };
    }
    case "poll": {
      const p = find(s.polls, id);
      if (!p || p.confirmedOptionId || !p.options.some((o) => o.id === option)) return GONE;
      actions.toggleVote(id, option!);
      return { undo: () => actions.toggleVote(id, option!) };
    }
    case "shopping": return s.shopping.some((x) => v.ask.items.includes(x.id)) ? { undo: mark(v, "yes") } : GONE;
    case "expense": return find(s.expenses, id) ? { undo: mark(v, "yes") } : GONE;
  }
}

export function sayNo(s: State, v: AskView): Answered {
  const id = v.ask.items[0];
  if (v.ask.kind === "event") {
    const e = find(s.events, id);
    if (!e) return GONE;
    return v.ask.start ? { undo: mark(v, "no") } : answerPlan(id, e.rsvp?.[ME], "no");
  }
  if (v.ask.kind === "task") {
    const t = find(s.tasks, id);
    if (!t) return GONE;
    if (t.assignee !== ME) return { undo: mark(v, "no") };
    const { assignee: _me, ...rest } = t;
    void _me;
    actions.putTask(rest as Task);
    return { undo: both(() => actions.putTask(t), mark(v, "no")) };
  }
  const list: readonly { id: string }[] = v.ask.kind === "poll" ? s.polls : v.ask.kind === "expense" ? s.expenses : s.shopping;
  return v.ask.items.some((x) => find(list, x)) ? { undo: mark(v, "no") } : GONE;
}

export function sayChange(s: State, v: AskView, to: Change): Answered {
  const id = v.ask.items[0], { spaceId } = v.ask;
  if (v.ask.kind === "event" && "start" in to) {
    const e = find(s.events, id);
    if (!e) return GONE;
    if (!v.ask.start) {
      const offer = actions.ask({ spaceId, kind: "event", items: [id], start: to.start, end: to.end });
      return { undo: () => actions.unask(offer) };
    }
    // It is my plan, so my other time is where it goes; the others are asked again.
    changePlan(e, { ...e, allDay: false, start: to.start, end: to.end });
    return { undo: both(() => actions.put("events", e), mark(v, "change")) };
  }
  if (v.ask.kind === "task" && "day" in to) {
    const t = find(s.tasks, id);
    if (!t) return GONE;
    const { by: _by, ...details } = clean(t as unknown as Record<string, unknown> & { due?: string });
    void _by;
    return { undo: both(actions.editTask(id, { ...details, title: t.title, due: to.day, assignee: ME }), mark(v, "change")) };
  }
  if (v.ask.kind === "shopping" && "items" in to) {
    const was = v.ask.items.map((x) => find(s.shopping, x)).filter((x) => x !== undefined);
    const lines = to.items.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
    if (!was.length || !lines.length) return GONE;
    const undos: (() => void)[] = [];
    was.forEach((x, i) => {
      if (i >= lines.length) { actions.deleteShopping(x.id); undos.push(() => actions.restore("shopping", x)); return; }
      const { title, qty } = parseQty(lines[i]);
      if (title === x.title && (qty ?? "") === (x.qty ?? "")) return;
      const next = { ...x, title, qty };
      if (!qty) delete next.qty;
      undos.push(actions.editShopping(next));
    });
    if (lines.length > was.length) { const added = actions.addShopping(spaceId, lines.slice(was.length)); undos.push(() => actions.unaddShopping(added)); }
    return { undo: both(...undos, mark(v, "change")) };
  }
  if (v.ask.kind === "poll" && "answer" in to) {
    const p = find(s.polls, id);
    if (!p || p.confirmedOptionId) return GONE;
    actions.suggestPollOption(id, to.answer, to.time);
    const after = find(getState().polls, id)!;
    return { undo: () => actions.putPollBack(p, after) };
  }
  if (v.ask.kind === "expense" && "minor" in to) {
    const c = find(s.expenses, id);
    if (!c) return GONE;
    const { id: _id, thanks: _thanks, ...rest } = c;
    void _id; void _thanks;
    const shares = splitByWeights(to.minor, c.shares.map((x) => ({ memberId: x.memberId, weight: x.amountMinor })));
    // A corrected cost is a new one (the old one stays as it was written), so whoever added it is asked about this one.
    const next = actions.replaceExpense(id, { ...rest, totalMinor: to.minor, shares });
    if (!next) return GONE;
    const ask = actions.ask({ spaceId, kind: "expense", items: [next] });
    return { undo: () => { actions.unask(ask); actions.replaceExpense(next, c); } };
  }
  return GONE;
}

function answerPlan(id: string, was: "going" | "maybe" | "no" | undefined, a: "going" | "no"): Answered {
  actions.answerEvent(id, a);
  return { undo: () => actions.answerEvent(id, was ?? null) };
}
