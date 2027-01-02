/**
 * Turns a local state change into sync operations and merges a cloud pull with
 * changes that have not been uploaded yet. Pure; unit-tested in sync.test.ts.
 */
import { changedBudget, type BudgetChange } from "../domain/budget";
import type { Budget, CalEvent, Poll, Settlement, ShopItem, State, Task } from "../store";
import { eventRow, LOCAL_ME, shopRow, taskRow, type CloudData } from "./mapping";

export type ItemKind = "event" | "availability" | "task" | "shopping" | "note" | "poll" | "expense" | "settlement" | "budget" | "activity" | "meal" | "mealTemplate" | "ask";
export type OpKind = "space" | "member" | "profile" | ItemKind;

export interface Op {
  kind: OpKind;
  id: string;
  op: "put" | "del";
  /** members only: the space they belong to */
  spaceId?: string;
  /** Failed upload attempts that may succeed later (WCW-036). A newer change to the row starts again at 0. */
  attempts?: number;
  /**
   * polls only: this device took answers out (an edit), so the upload removes answers it no
   * longer has. Without it nothing is removed, so an answer someone else just added stays (WCW-145).
   */
  prune?: boolean;
  /** polls only: what this change touched. Without it, as for something new or in changes from an older version, all of it goes up. */
  change?: PollChange;
  /**
   * polls only: the answers it was closed with here when it was opened again, each with its plan. Only a poll closed
   * like that opens for everyone (WCW-253): an older version's vote opens nothing, nor does a closing undone before it
   * went up open one that somebody else closed meanwhile, be it with the same answer.
   */
  opened?: Closing[];
  /**
   * expenses only: this device put the cost on a budget line, or took it off one (WCW-227). Without
   * it the upload leaves the line alone, so a thank-you never undoes what someone else just sorted.
   */
  sorted?: boolean;
  /**
   * It was there before this change. If somebody deleted it meanwhile, the change doesn't bring it
   * back (WCW-234, WCW-235). Without it: something new, or a change from an older version.
   */
  edit?: boolean;
  /**
   * expenses only: the cost this one corrects. A cost is never changed in place: the old one goes and a
   * new one comes. If the old one is gone, somebody deleted or corrected it meanwhile (WCW-234).
   */
  corrects?: string;
  /**
   * plans only: nothing changed but my own answer. Only that goes up: the plan on this phone may be older than what
   * somebody else made of it, and an answer must not move it back (WCW-259).
   */
  answer?: true;
  /**
   * tasks only: nothing changed but whose it is, from whom (undefined: nobody's). Only that goes up, and only while it is
   * still theirs and not done: a "Yes, I'll do it" from a phone that is behind undoes nothing (WCW-259).
   */
  assigned?: { from?: string };
  /**
   * plans, to-dos and grocery items: the columns this change touched, and MY_ANSWER. Only these go up (WCW-267): the rest of
   * the row on this phone may be older than what somebody else made of it. Without it, as for something new or in a change
   * from an older version, all of it goes up.
   */
  fields?: string[];
  /**
   * budgets only: what this change touched in it. Only that goes up, into what is there by then (WCW-267). Without it, as
   * for a budget set or removed, or in a change from an older version, all of it does.
   */
  budget?: BudgetChange;
  /**
   * payments only: with this one, so many of the same amount between the same two people on the same day were known here.
   * When as many are in the account already, the other person has written this one down too, and it counts once (WCW-267).
   */
  nth?: number;
  /** The account refused it before, and it gets another try (WCW-245). Until it goes up nobody else can see it, the same as while it was held back. */
  again?: boolean;
  /**
   * Tells this change from an earlier or a later one to the same row, in every window of the app (WCW-233).
   * Later ones sort last. Changes left waiting by an older version have none.
   */
  n?: string;
}

/** How a poll was closed: its answer, and the plan made from it. */
export interface Closing { option: string; plan?: string }

/**
 * What one change of a poll touched (WCW-248, WCW-251). Only that goes up: the rest on this phone may be older than
 * what somebody else made of it meanwhile, and a late vote would open their closed poll, or take back their question.
 */
export interface PollChange {
  question?: true;
  /** The closing date. */
  date?: true;
  /** It was closed, opened again, or got another plan. */
  decision?: true;
  /** Answers added and taken out; a reworded one is both. */
  added: string[];
  removed: string[];
  /** Whose votes changed. */
  voters: string[];
}

/** What a change still has to say when a newer one to the same row takes its place in the queue. */
const LASTING = ["prune", "sorted", "corrects", "again"] as const;

export const COLLECTIONS: Record<ItemKind, keyof CloudData> = {
  event: "events",
  availability: "availability",
  task: "tasks",
  shopping: "shopping",
  note: "notes",
  poll: "polls",
  expense: "expenses",
  settlement: "settlements",
  budget: "budgets",
  activity: "activity",
  meal: "meals",
  mealTemplate: "mealTemplates",
  ask: "asks",
};

/**
 * Upload order: parents before children. Deletes run in reverse.
 * Polls go before events: an event made from a poll points at it (events.from_poll_id), and the
 * poll's link back to the event (polls.event_id) is set once the event exists (see sync.ts apply).
 * The line about a tick goes before the tick (WCW-261): whoever hears of the tick then has the line too, and counts it.
 */
export const ORDER: OpKind[] = ["profile", "space", "member", "poll", "event", "availability", "activity", "task", "shopping", "note", "expense", "settlement", "budget", "mealTemplate", "meal", "ask"];

/** Stands among the columns of a changed plan for my own answer to it, which has a table of its own. */
export const MY_ANSWER = "rsvp";
/** What goes up in parts: "me" stays as it is here, it is the same before and after. */
const ROWS: { [K in ItemKind]?: (x: never) => object } = { event: eventRow, task: (t: Task) => taskRow(t, {}), shopping: (x: ShopItem) => shopRow(x) };
/** What says nothing on its own: when the first changed, the others go along. An only-me to-do is never somebody else's job. */
const ALONG: Record<string, string[]> = {
  starts_at: ["ends_at", "all_day"], ends_at: ["starts_at", "all_day"], all_day: ["starts_at", "ends_at"], done: ["done_at"], is_private: ["assignee_id"],
};

export const opKey = (o: Pick<Op, "kind" | "id">) => `${o.kind}:${o.id}`;
/** Names this very change, not only its row. */
export const opMark = (o: Op) => `${opKey(o)} ${o.n ?? ""}`;

export function diffState(prev: State, next: State): Op[] {
  const ops: Op[] = [];
  if (prev.profile.name !== next.profile.name || prev.profile.currency !== next.profile.currency || prev.profile.avatar !== next.profile.avatar) ops.push({ kind: "profile", id: "me", op: "put" });

  const prevSpaces = new Map(prev.spaces.map((s) => [s.id, s]));
  const nextSpaces = new Map(next.spaces.map((s) => [s.id, s]));
  for (const [id, s] of nextSpaces) {
    const p = prevSpaces.get(id);
    if (!p || p.name !== s.name) ops.push({ kind: "space", id, op: "put", ...(p ? { edit: true } : {}) });
    const before = new Map((p?.members ?? []).map((m) => [m.id, m]));
    for (const m of s.members) {
      if (m.id === LOCAL_ME) continue; // my own row is created by the server
      const b = before.get(m.id);
      if (!b || b.name !== m.name) ops.push({ kind: "member", id: m.id, op: "put", spaceId: id });
    }
    if (p) for (const m of p.members) if (m.id !== LOCAL_ME && !s.members.some((x) => x.id === m.id)) ops.push({ kind: "member", id: m.id, op: "del", spaceId: id });
  }
  for (const id of prevSpaces.keys()) if (!nextSpaces.has(id)) ops.push({ kind: "space", id, op: "del" });

  for (const kind of Object.keys(COLLECTIONS) as ItemKind[]) {
    const key = COLLECTIONS[kind];
    const before = prev[key] as { id: string }[];
    const after = next[key] as { id: string }[];
    if (before === after) continue;
    const prevById = new Map(before.map((x) => [x.id, x]));
    const nextIds = new Set(after.map((x) => x.id));
    // One cost gone and one new in the same step: that is a correction (see replaceExpense in the store).
    const old = kind === "expense" ? before.filter((x) => !nextIds.has(x.id)) : [];
    const isCorrection = old.length === 1 && after.filter((x) => !prevById.has(x.id)).length === 1;
    for (const x of after) {
      const was = prevById.get(x.id);
      if (was === x) continue;
      ops.push({
        kind, id: x.id, op: "put",
        ...(was ? { edit: true, ...changedFields(kind, was, x) } : isCorrection ? { corrects: old[0].id } : {}),
        ...(kind === "poll" && was && droppedOption(was as never, x as never) ? { prune: true } : {}),
        ...(kind === "poll" && was ? { change: pollChange(was as Poll, x as Poll) } : {}),
        ...(kind === "poll" ? openedFrom(was as Poll | undefined, x as Poll) : {}),
        ...(kind === "expense" && lineOf(was) !== lineOf(x) ? { sorted: true } : {}),
        ...(kind === "settlement" ? { nth: (after as Settlement[]).filter((y) => isSamePayment(x as Settlement, y)).length } : {}),
        ...(kind === "budget" && was ? { budget: changedBudget(was as Budget, x as Budget) } : {}),
        ...(kind === "event" && was && onlyThis("rsvp", was as CalEvent, x as CalEvent) ? { answer: true } : {}),
        ...(kind === "task" && was && !(x as Task).done && onlyThis("assignee", was as Task, x as Task) ? { assigned: (was as Task).assignee ? { from: (was as Task).assignee } : {} } : {}),
      });
    }
    // History lines leave a device when they age out of its short window; that is not a delete for everyone.
    if (kind === "activity") continue;
    for (const x of before) if (!nextIds.has(x.id) && spaceStillExists(x, nextSpaces)) ops.push({ kind, id: x.id, op: "del" });
  }
  return ops;
}

const isSamePayment = (x: Settlement, y: Settlement) => (["spaceId", "from", "to", "currency", "amountMinor", "date"] as const).every((k) => x[k] === y[k]);

/** An answer the poll had before is gone from it now. */
function droppedOption(before: { options: { id: string }[] }, after: { options: { id: string }[] }) {
  const now = new Set(after.options.map((o) => o.id));
  return before.options.some((o) => !now.has(o.id));
}

/** One field is all that differs. */
const onlyThis = <T extends object>(field: keyof T, was: T, now: T) =>
  was[field] !== now[field] && ([...new Set([...Object.keys(was), ...Object.keys(now)])] as (keyof T)[]).every((k) => k === field || was[k] === now[k]);

/** The columns in which the two differ (WCW-267). */
function changedFields(kind: ItemKind, was: object, now: object): Pick<Op, "fields"> {
  const row = ROWS[kind] as ((x: object) => object) | undefined;
  if (!row) return {};
  try {
    const before = row(was) as Record<string, unknown>;
    const changed = Object.entries(row(now)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])).flatMap(([k]) => [k, ...(ALONG[k] ?? [])]);
    if (kind === "event" && (was as CalEvent).rsvp?.[LOCAL_ME] !== (now as CalEvent).rsvp?.[LOCAL_ME]) changed.push(MY_ANSWER);
    return { fields: [...new Set(changed)] };
  } catch { return {}; } // a damaged time: it is the upload's to say so
}

/** Opened again: how it was closed. */
const openedFrom = (was: Poll | undefined, now: Poll): Pick<Op, "opened"> =>
  was?.confirmedOptionId && !now.confirmedOptionId ? { opened: [{ option: was.confirmedOptionId, ...(was.eventId ? { plan: was.eventId } : {}) }] } : {};

function pollChange(was: Poll, now: Poll): PollChange {
  const before = new Set(was.options.map((o) => o.id)), after = new Set(now.options.map((o) => o.id));
  // The answers somebody picked. One that was taken out took its votes with it: that is no change of mind.
  const picks = (p: Poll, id: string) => p.options.filter((o) => after.has(o.id) && o.votes.includes(id)).map((o) => o.id).sort().join();
  return {
    ...(was.question !== now.question ? { question: true } : {}),
    ...(was.deadline !== now.deadline ? { date: true } : {}),
    ...(was.confirmedOptionId !== now.confirmedOptionId || was.eventId !== now.eventId ? { decision: true } : {}),
    added: [...after].filter((id) => !before.has(id)),
    removed: [...before].filter((id) => !after.has(id)),
    voters: [...new Set([...was.options, ...now.options].flatMap((o) => o.votes))].filter((id) => picks(was, id) !== picks(now, id)),
  };
}

/**
 * Two windows that join the same two changes must write the same words, whichever of them comes first: or each puts its own
 * over the other's as soon as it hears of it, again and again (WCW-267). So lists and names go in one order.
 */
const both = (a: string[], b: string[]) => [...new Set([...a, ...b])].sort();
const inOrder = <T extends object>(x: T) => Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) as T;

/** The budget line someone put a cost on. */
const lineOf = (x: object | undefined) => (x as { category?: string } | undefined)?.category;

/** Items removed because their whole space was deleted are removed by the database cascade. */
function spaceStillExists(x: { id: string }, spaces: Map<string, unknown>) {
  const spaceId = (x as { spaceId?: string }).spaceId;
  return !spaceId || spaces.has(spaceId);
}

/** Everything in one space, as changes to upload. */
export function contentsOf(s: State, spaceId: string): Op[] {
  const rest = { ...s, spaces: s.spaces.filter((x) => x.id !== spaceId) };
  for (const key of Object.values(COLLECTIONS)) Object.assign(rest, { [key]: (s[key] as { spaceId?: string }[]).filter((x) => x.spaceId !== spaceId) });
  return diffState(rest, s).filter((o) => o.kind !== "space");
}

/** Adds ops to the queue; a later op on the same row replaces the earlier one. */
export function enqueue(queue: Op[], ops: Op[]): Op[] {
  const byKey = new Map(queue.map((o) => [opKey(o), o]));
  for (const next of ops) {
    const o = next.corrects ? inPlaceOf(byKey.get(opKey({ kind: next.kind, id: next.corrects })), next) : next;
    const k = opKey(o);
    const was = byKey.get(k);
    byKey.delete(k); // re-insert at the end to keep causal order
    // Deleted and brought back by Undo before anything went up: it was opened again all the same (WCW-253).
    byKey.set(k, was && o.op === "put" ? follow(was, o) : was?.opened ? { ...o, opened: was.opened } : o);
  }
  return [...byKey.values()];
}

/** A cost that corrects one still waiting itself: nobody else has seen that one, so it corrects what that one did, if anything. */
function inPlaceOf(waiting: Op | undefined, o: Op): Op {
  if (waiting?.op !== "put" || waiting.edit) return o;
  const { corrects: _unseen, ...rest } = o;
  void _unseen;
  return waiting.corrects ? { ...rest, corrects: waiting.corrects } : rest;
}

/** A put on top of a change to the same row that still waits. */
function follow(was: Op, o: Op): Op {
  // a poll edit still waiting to upload keeps its removals when a vote follows it
  const next: Op = { ...Object.fromEntries(LASTING.filter((f) => was[f]).map((f) => [f, was[f]])), ...o };
  if (was.op === "put" && !was.answer) delete next.answer; // the plan itself still has to go up
  // from whom it was when somebody else last saw it: the earlier change says so, whichever of the two a window comes to first
  if (was.op === "put") { if (was.assigned && o.assigned) next.assigned = (was.n && o.n && was.n >= o.n ? o : was).assigned; else delete next.assigned; }
  if (was.op === "put" && !was.edit) delete next.edit; // new, and not up yet: a new name makes it no older
  if (was.opened) next.opened = [...was.opened, ...(o.opened ?? [])].filter((x, i, all) => all.findIndex((y) => y.option === x.option && y.plan === x.plan) === i);
  // Closed and then voted on, both still waiting: it is closed all the same. On top of something new, or of a change from an older version, all of it goes up.
  if (was.op === "put") {
    if (was.change && o.change) next.change = inOrder({ ...was.change, ...o.change, added: both(was.change.added, o.change.added), removed: both(was.change.removed, o.change.removed), voters: both(was.change.voters, o.change.voters) });
    else delete next.change;
    if (was.fields && o.fields) next.fields = both(was.fields, o.fields);
    else delete next.fields;
    if (was.budget && o.budget) next.budget = inOrder({ ...was.budget, ...o.budget, lines: both(was.budget.lines, o.budget.lines), names: both(was.budget.names, o.budget.names), added: both(was.budget.added, o.budget.added), goals: both(was.budget.goals, o.budget.goals) });
    else delete next.budget;
  }
  return inOrder(next);
}

export function sortForFlush(queue: Op[]): Op[] {
  const rank = (o: Op) => (o.op === "put" ? ORDER.indexOf(o.kind) : 100 + (ORDER.length - ORDER.indexOf(o.kind)));
  return [...queue].sort((a, b) => rank(a) - rank(b));
}

/**
 * Cloud data wins, except rows with an un-uploaded local change: those keep
 * their local version (put) or stay removed (del). Spaces created on this
 * device and not yet uploaded are kept with everything in them.
 */
export function mergePending(cloud: CloudData, local: State, queue: Op[]): CloudData {
  const pending = new Map(queue.map((o) => [opKey(o), o]));
  const out = { ...cloud } as CloudData;

  const cloudSpaceIds = new Set(cloud.spaces.map((s) => s.id));
  const localOnlySpaces = local.spaces.filter((s) => !cloudSpaceIds.has(s.id) && pending.get(opKey({ kind: "space", id: s.id }))?.op === "put");
  const keepLocalSpace = new Set(localOnlySpaces.map((s) => s.id));

  out.spaces = [
    ...cloud.spaces
      .filter((s) => pending.get(opKey({ kind: "space", id: s.id }))?.op !== "del")
      .map((s) => {
        const loc = local.spaces.find((x) => x.id === s.id);
        if (!loc) return s;
        const name = pending.has(opKey({ kind: "space", id: s.id })) ? loc.name : s.name;
        const members = s.members.filter((m) => pending.get(opKey({ kind: "member", id: m.id }))?.op !== "del");
        for (const m of loc.members) {
          const p = pending.get(opKey({ kind: "member", id: m.id }));
          if (p?.op === "put") {
            const i = members.findIndex((x) => x.id === m.id);
            if (i >= 0) members[i] = m;
            else members.push(m);
          }
        }
        return { ...s, name, members };
      }),
    ...localOnlySpaces,
  ];

  // a space deleted here goes with everything in it, also while the deletion waits to go up
  const gone = (spaceId: string) => pending.get(opKey({ kind: "space", id: spaceId }))?.op === "del";
  for (const kind of Object.keys(COLLECTIONS) as ItemKind[]) {
    const key = COLLECTIONS[kind];
    const cloudItems = cloud[key] as { id: string; spaceId: string }[];
    const localItems = local[key] as { id: string; spaceId: string }[];
    const merged = cloudItems.filter((x) => pending.get(opKey({ kind, id: x.id }))?.op !== "del" && !gone(x.spaceId));
    const index = new Map(merged.map((x, i) => [x.id, i]));
    for (const x of localItems) {
      const p = pending.get(opKey({ kind, id: x.id }));
      if (p?.op === "put" || keepLocalSpace.has(x.spaceId)) {
        const i = index.get(x.id);
        if (i !== undefined) merged[i] = x;
        else merged.push(x);
      }
    }
    (out as unknown as Record<string, unknown>)[key] = merged;
  }
  return out;
}

/** Rewrites one space id everywhere (after the server assigned the real id). */
export function remapSpace<T extends Pick<State, keyof CloudData>>(s: T, from: string, to: string): T {
  const fix = <X extends { spaceId: string }>(xs: X[]) => xs.map((x) => (x.spaceId === from ? { ...x, spaceId: to } : x));
  return {
    ...s,
    spaces: s.spaces.map((x) => (x.id === from ? { ...x, id: to } : x)),
    events: fix(s.events),
    availability: fix(s.availability),
    tasks: fix(s.tasks),
    shopping: fix(s.shopping),
    notes: fix(s.notes),
    polls: fix(s.polls),
    expenses: fix(s.expenses),
    settlements: fix(s.settlements),
    // a budget's id is its space's id
    budgets: fix(s.budgets ?? []).map((x) => (x.id === from ? { ...x, id: to } : x)),
    activity: fix(s.activity ?? []),
    meals: fix(s.meals ?? []),
    mealTemplates: fix(s.mealTemplates ?? []),
    asks: fix(s.asks ?? []),
  };
}
