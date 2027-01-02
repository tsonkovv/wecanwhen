/**
 * Local model <-> Supabase rows (schema v1: supabase/migrations). Pure, no
 * framework imports; unit-tested in mapping.test.ts.
 *
 * Locally the signed-in person is always the member id "me" (ME). In the
 * database each person has one space_members row per space, so "me" is
 * translated per space using the `me` map (spaceId -> my member row id).
 */
import { cleanAvatar } from "../domain/avatars";
import { guestVoteId } from "../guestPoll";
import { cleanCategories, cleanGoals, type BudgetCategory, type SpendGoal } from "../domain/budget";
import type { AvailabilityStatus } from "../domain/availability";
import type { Currency } from "../domain/money";
import type { SpaceKind } from "../domain/entitlements";
import { FORMER_MEMBER } from "../domain/people";
import { isRepeat, type Repeat } from "../domain/repeat";
import { remindOf, type Remind } from "../domain/remind";
import { clean } from "../domain/taskDetails";
import { isAnswer, type Answer } from "../domain/whosIn";
import { ACTIONS, LISTS, type Activity, type ActivityAction, type ActivityList } from "../domain/activity";
import { ASK_KINDS, isAskAnswer, isAskWhy, withTaken, type Ask, type AskAnswer, type AskKind } from "../domain/asks";
import type { Ingredient, Meal, MealTemplate } from "../domain/meals";
import { ITEM_CHECKS } from "../domain/validate";
import type { Budget, CalEvent, AvailabilityEntry, Expense, Note, Poll, Settlement, ShopItem, Space, State, Task } from "../store";

export const LOCAL_ME = "me";

export type MeMap = Record<string, string>;

/* ---------------- row shapes (subset of columns we read/write) ---------------- */

export interface SpaceRow { id: string; name: string; kind: SpaceKind; owner_id: string; created_at: string }
export interface MemberRow { id: string; space_id: string; user_id: string | null; display_name: string; role: "owner" | "admin" | "member"; avatar?: string | null; /** This name voted through a poll's link (WCW-153). */ by_link?: boolean }
export interface ProfileRow { id: string; display_name: string; currency: string; avatar?: string | null }
export interface EventRow { id: string; space_id: string; title: string; starts_at: string; ends_at: string; all_day: boolean; note: string | null; from_poll_id: string | null }
export interface AvailabilityRow { id: string; space_id: string; member_id: string; starts_at: string; ends_at: string; status: AvailabilityStatus; label?: string | null }
export interface TaskRow { id: string; space_id: string; title: string; due_on: string | null; assignee_id: string | null; done: boolean; created_at?: string; /** Needs migration 20261214060000_task_repeat.sql. */ repeat?: Repeat | null; /** Detail columns (WCW-058), need migration 20261215054500_task_details.sql. */ kind?: string | null; due_time?: string | null; minutes?: number | null; place?: string | null; note?: string | null; is_private?: boolean; created_by?: string | null;
  /** Who-did-what (WCW-103), migration 20261215194500_task_activity.sql; *_by stamped by the database. */
  done_by?: string | null; done_at?: string | null; edited_by?: string | null; edited_at?: string | null;
  /** Long-term reminder (WCW-224), migration 20261224151500_reminders.sql. */
  remind?: Remind | null }
export interface ShopRow {
  id: string; space_id: string; title: string; qty: string | null; done: boolean; created_at?: string; created_by?: string | null;
  /** Who-did-what (WCW-103), migration 20261215191500_list_activity.sql. The database stamps the *_by columns; clients send only the times. */
  done_by?: string | null; done_at?: string | null; edited_by?: string | null; edited_at?: string | null;
}
/** One line of a list's history (WCW-103). member_id is stamped by the database. */
export interface ActivityRow { id: string; space_id: string; list: string; item_id: string; title: string; action: string; member_id?: string | null; at: string; was?: string | null }
export interface NoteRow { id: string; space_id: string; body: string; created_at?: string }
export interface PollRow { id: string; space_id: string; question: string; closes_on: string | null; confirmed_option_id: string | null; event_id: string | null; created_at?: string; hide_votes?: boolean }
export interface PollOptionRow { id: string; space_id: string; poll_id: string; label: string; starts_at: string | null; ends_at: string | null; position: number }
/** Who's in (WCW-052). Needs migration 20261215020000_event_responses.sql. */
export interface ResponseRow { space_id: string; event_id: string; member_id: string; answer: Answer; /** The account that gave it; the database fills it in. */ created_by?: string | null }
export interface PollVoteRow { space_id: string; option_id: string; member_id: string; /** The account that gave it; none for a vote from the poll's link. */ created_by?: string | null }
/** A vote from the poll's link (WCW-153), by someone without an account. Read-only here. */
export interface GuestVoteRow { space_id: string; option_id: string; guest_key: string; name: string }
export interface ExpenseRow { id: string; space_id: string; title: string; paid_by: string; currency: string; total_minor: number; spent_on: string; /** WCW-217; absent on a database without it. */ treat?: boolean; event_id?: string | null; /** WCW-227, migration 20261224220500_budget_goals.sql. */ category?: string | null }
export interface ThanksRow { space_id: string; expense_id: string; member_id: string }
export interface ShareRow { space_id: string; expense_id: string; member_id: string; amount_minor: number }
/** Shared monthly budget (WCW-077). Needs migration 20261215103000_space_budgets.sql. */
export interface BudgetRow { space_id: string; currency: string; monthly_minor: number; updated_at?: string; /** WCW-082, migration 20261215124200_budget_categories.sql. */ categories?: BudgetCategory[] | null; /** WCW-227, migration 20261224220500_budget_goals.sql. */ goals?: SpendGoal[] | null }
export interface SettlementRow { id: string; space_id: string; from_member: string; to_member: string; currency: string; amount_minor: number; settled_on: string }

/** WeCanEat (WCW-212), migration 20261222121200_meals.sql. Member ids inside portions and cooks are translated like any other. */
export interface MealRow {
  id: string; space_id: string; event_id: string | null; meal_date: string; title: string; source: string | null; portions: { memberId: string; n: number }[]; ingredients: Ingredient[];
  listed: number; cooks: string[] | null; cooked_at: string | null; kcal: number | null; expense_id: string | null; created_at?: string;
}
export interface MealTemplateRow { id: string; space_id: string; title: string; ingredients: Ingredient[]; serves: number; method: string | null; created_at?: string }

/** Questions (WCW-259), migration 20261230090000_asks.sql. The database stamps created_by, and only that person can take one back. */
export interface AskRow { id: string; space_id: string; item_kind: string; item_ids: string[]; starts_at: string | null; ends_at: string | null; created_by?: string | null; created_at?: string; /** Why (WCW-260), migration 20261230120000_ask_reason.sql. */ reason?: string | null }
export interface AskAnswerRow { space_id: string; ask_id: string; member_id: string; answer: AskAnswer; created_by?: string | null }

export interface CloudRows {
  profile: ProfileRow | null;
  spaces: SpaceRow[];
  members: MemberRow[];
  events: EventRow[];
  availability: AvailabilityRow[];
  tasks: TaskRow[];
  shopping: ShopRow[];
  notes: NoteRow[];
  polls: PollRow[];
  pollOptions: PollOptionRow[];
  pollVotes: PollVoteRow[];
  expenses: ExpenseRow[];
  shares: ShareRow[];
  settlements: SettlementRow[];
  /** Who's in answers; null while the database doesn't have the table yet. */
  responses?: ResponseRow[] | null;
  /** Monthly budgets; null while the database doesn't have the table yet. */
  budgets?: BudgetRow[] | null;
  /** List history (WCW-103); null while the database doesn't have the table yet. */
  activity?: ActivityRow[] | null;
  /** Votes from poll links (WCW-153). */
  guestVotes?: GuestVoteRow[];
  /** Thanks for costs (WCW-217); null = not asked for, or the table isn't there yet. */
  thanks?: ThanksRow[] | null;
  /** WeCanEat; null while the database doesn't have the tables yet. */
  meals?: MealRow[] | null;
  mealTemplates?: MealTemplateRow[] | null;
  /** Questions and answers (WCW-259); null while the database doesn't have them yet. */
  asks?: AskRow[] | null;
  askAnswers?: AskAnswerRow[] | null;
}

export const iso = (ms: number) => new Date(ms).toISOString();
export const ms = (t: string | null | undefined) => (t ? Date.parse(t) : 0);
const orUndef = <T>(v: T | null | undefined): T | undefined => (v === null || v === undefined ? undefined : v);

/** "me" -> my member row in that space; everything else unchanged. */
export const outId = (me: MeMap, spaceId: string, id: string) => (id === LOCAL_ME ? me[spaceId] ?? id : id);
/** my member row -> "me". */
export const inId = (me: MeMap, spaceId: string, id: string) => (me[spaceId] && id === me[spaceId] ? LOCAL_ME : id);

/* ---------------- rows -> local ---------------- */

export type CloudData = Pick<State, "spaces" | "events" | "availability" | "tasks" | "shopping" | "notes" | "polls" | "expenses" | "settlements" | "budgets" | "activity" | "meals" | "mealTemplates" | "asks">;

export function rowsToLocal(r: CloudRows, userId: string): { data: CloudData; me: MeMap; profile: { name: string; currency: Currency; avatar?: string } | null } {
  const me: MeMap = {};
  for (const m of r.members) if (m.user_id === userId) me[m.space_id] = m.id;
  const i = (spaceId: string, id: string) => inId(me, spaceId, id);

  const membersBySpace = new Map<string, MemberRow[]>();
  for (const m of r.members) membersBySpace.set(m.space_id, [...(membersBySpace.get(m.space_id) ?? []), m]);
  /** Who added a row: their member id in that space ("me" for this account). */
  const byMember = (spaceId: string, userId: string) => {
    const m = membersBySpace.get(spaceId)?.find((x) => x.user_id === userId);
    return m ? i(spaceId, m.id) : undefined;
  };

  const spaces: Space[] = r.spaces
    .filter((s) => me[s.id]) // only spaces I am a member of
    .map((s) => {
      const rows = membersBySpace.get(s.id) ?? [];
      const ownerRow = rows.find((m) => m.role === "owner");
      // keep me first, then others in a stable order
      const ordered = [...rows].sort((a, b) => (a.user_id === userId ? -1 : b.user_id === userId ? 1 : a.display_name.localeCompare(b.display_name)));
      return {
        id: s.id,
        name: s.name,
        kind: s.kind,
        createdAt: ms(s.created_at),
        owner: s.owner_id === userId ? LOCAL_ME : ownerRow?.id ?? s.owner_id,
        members: ordered.map((m) => { const avatar = cleanAvatar(m.avatar); return { id: i(s.id, m.id), name: m.display_name, ...(m.user_id ? { account: true } : {}), ...(m.by_link && !m.user_id ? { byLink: true } : {}), ...(avatar ? { avatar } : {}) }; }),
      };
    });

  // An answer is that person's own (WCW-256). Until then somebody with an account could give it for a name nobody had joined
  // as. What a person without one said themselves names no account: a vote by a poll's link, and everything from before
  // their account was deleted. For any other name that only means whoever gave the answer has deleted theirs.
  const joined = new Set(r.members.filter((m) => m.user_id).map((m) => m.id));
  const gone = new Set(r.members.filter((m) => m.display_name === FORMER_MEMBER).map((m) => m.id));
  const votes = new Set(r.members.filter((m) => m.by_link).map((m) => m.id));
  const isTheirOwn = (x: { member_id: string; created_by?: string | null }, isVote = false) =>
    joined.has(x.member_id) || (!x.created_by && (gone.has(x.member_id) || (isVote && votes.has(x.member_id))));
  const rsvpByEvent = new Map<string, Record<string, Answer>>();
  for (const x of r.responses ?? []) {
    if (!isAnswer(x.answer) || !isTheirOwn(x)) continue;
    rsvpByEvent.set(x.event_id, { ...(rsvpByEvent.get(x.event_id) ?? {}), [i(x.space_id, x.member_id)]: x.answer });
  }
  const events: CalEvent[] = r.events.map((e) => ({
    id: e.id, spaceId: e.space_id, title: e.title, start: ms(e.starts_at), end: ms(e.ends_at), allDay: e.all_day,
    ...(e.note ? { note: e.note } : {}), ...(e.from_poll_id ? { fromPollId: e.from_poll_id } : {}),
    ...(rsvpByEvent.has(e.id) ? { rsvp: rsvpByEvent.get(e.id) } : {}),
  }));

  const availability: AvailabilityEntry[] = r.availability.map((a) => ({
    id: a.id, spaceId: a.space_id, memberId: i(a.space_id, a.member_id), start: ms(a.starts_at), end: ms(a.ends_at), status: a.status,
    ...(a.label ? { label: a.label } : {}),
  }));

  const tasks: Task[] = r.tasks.map((t) => ({
    id: t.id, spaceId: t.space_id, title: t.title, due: orUndef(t.due_on), assignee: t.assignee_id ? i(t.space_id, t.assignee_id) : undefined,
    done: t.done, createdAt: ms(t.created_at),
    ...(isRepeat(t.repeat) ? { repeat: { ...t.repeat, rotate: t.repeat.rotate?.map((id) => i(t.space_id, id)) ?? undefined } } : {}),
    ...(remindOf(t) ? { remind: remindOf(t) } : {}),
    ...clean({
      kind: t.kind, time: t.due_time?.slice(0, 5), mins: t.minutes, place: t.place, note: t.note, private: t.is_private, due: orUndef(t.due_on),
      by: t.created_by ? byMember(t.space_id, t.created_by) : undefined,
    }),
    // a chore's last turn keeps who did it while the chore stays open, so done_by counts without done
    ...(t.done_by && t.done_at ? { doneBy: i(t.space_id, t.done_by), doneAt: ms(t.done_at) } : {}),
    ...(t.edited_by ? { editedBy: i(t.space_id, t.edited_by), ...(t.edited_at ? { editedAt: ms(t.edited_at) } : {}) } : {}),
  }));

  const shopping: ShopItem[] = r.shopping.map((x) => {
    const item: ShopItem = { id: x.id, spaceId: x.space_id, title: x.title, qty: orUndef(x.qty), done: x.done, createdAt: ms(x.created_at) };
    const added = x.created_by ? byMember(x.space_id, x.created_by) : undefined;
    if (added) item.addedBy = added;
    if (x.done && x.done_by) { item.doneBy = i(x.space_id, x.done_by); if (x.done_at) item.doneAt = ms(x.done_at); }
    if (x.edited_by) { item.editedBy = i(x.space_id, x.edited_by); if (x.edited_at) item.editedAt = ms(x.edited_at); }
    return item;
  });
  const notes: Note[] = r.notes.map((n) => ({ id: n.id, spaceId: n.space_id, text: n.body, createdAt: ms(n.created_at) })).sort((a, b) => b.createdAt - a.createdAt);

  const votesByOption = new Map<string, string[]>();
  for (const v of r.pollVotes) if (isTheirOwn(v, true)) votesByOption.set(v.option_id, [...(votesByOption.get(v.option_id) ?? []), i(v.space_id, v.member_id)]);
  for (const g of r.guestVotes ?? []) votesByOption.set(g.option_id, [...(votesByOption.get(g.option_id) ?? []), guestVoteId(g.guest_key, g.name)]);
  const optionsByPoll = new Map<string, PollOptionRow[]>();
  for (const o of r.pollOptions) optionsByPoll.set(o.poll_id, [...(optionsByPoll.get(o.poll_id) ?? []), o]);
  const polls: Poll[] = r.polls
    .map((p) => ({
      id: p.id, spaceId: p.space_id, question: p.question, deadline: orUndef(p.closes_on), createdAt: ms(p.created_at),
      ...(p.confirmed_option_id ? { confirmedOptionId: p.confirmed_option_id } : {}), ...(p.event_id ? { eventId: p.event_id } : {}),
      ...(p.hide_votes ? { hidden: true } : {}),
      options: (optionsByPoll.get(p.id) ?? [])
        .sort((a, b) => a.position - b.position)
        .map((o) => ({ id: o.id, label: o.label, ...(o.starts_at ? { start: ms(o.starts_at), end: ms(o.ends_at) } : {}), votes: votesByOption.get(o.id) ?? [] })),
    }))
    .sort((a, b) => b.createdAt - a.createdAt);

  const sharesByExpense = new Map<string, ShareRow[]>();
  for (const s of r.shares) sharesByExpense.set(s.expense_id, [...(sharesByExpense.get(s.expense_id) ?? []), s]);
  const thanksByExpense = new Map<string, string[]>();
  for (const t of r.thanks ?? []) thanksByExpense.set(t.expense_id, [...(thanksByExpense.get(t.expense_id) ?? []), i(t.space_id, t.member_id)]);
  const expenses: Expense[] = r.expenses
    .map((e) => ({
      id: e.id, spaceId: e.space_id, title: e.title, paidBy: i(e.space_id, e.paid_by), currency: e.currency.trim() as Currency,
      totalMinor: Number(e.total_minor), date: e.spent_on,
      shares: (sharesByExpense.get(e.id) ?? []).map((s) => ({ memberId: i(e.space_id, s.member_id), amountMinor: Number(s.amount_minor) })),
      ...(e.treat ? { treat: true } : {}), ...(e.event_id ? { eventId: e.event_id } : {}), ...(thanksByExpense.has(e.id) ? { thanks: thanksByExpense.get(e.id) } : {}),
      ...(e.category ? { category: e.category } : {}),
    }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const settlements: Settlement[] = r.settlements.map((s) => ({
    id: s.id, spaceId: s.space_id, from: i(s.space_id, s.from_member), to: i(s.space_id, s.to_member), currency: s.currency.trim() as Currency,
    amountMinor: Number(s.amount_minor), date: s.settled_on,
  }));

  const budgets = (r.budgets ?? []).map(budgetOf);

  // An entry whose person left the space keeps no name (FORMER_MEMBER in the app).
  const activity: Activity[] = (r.activity ?? [])
    .filter((a) => (LISTS as readonly string[]).includes(a.list) && (ACTIONS as readonly string[]).includes(a.action))
    .map((a) => ({
      id: a.id, spaceId: a.space_id, list: a.list as ActivityList, itemId: a.item_id, title: a.title, action: a.action as ActivityAction,
      by: a.member_id ? i(a.space_id, a.member_id) : "", at: ms(a.at), ...(a.was ? { was: a.was } : {}),
    }));

  // Another device may run a newer release: a row this one can't read is left out, never half-shown.
  const meals: Meal[] = (r.meals ?? []).map((m) => ({
    id: m.id, spaceId: m.space_id, date: m.meal_date, title: m.title, ingredients: m.ingredients, listed: Number(m.listed), createdAt: ms(m.created_at),
    portions: Array.isArray(m.portions) ? m.portions.map((p) => ({ ...p, memberId: i(m.space_id, p.memberId) })) : m.portions,
    ...(m.event_id ? { eventId: m.event_id } : {}), ...(m.source ? { source: m.source } : {}), ...(m.expense_id ? { expenseId: m.expense_id } : {}),
    ...(m.cooks?.length ? { cooks: m.cooks.map((x) => i(m.space_id, x)) } : {}), ...(m.cooked_at ? { cookedAt: ms(m.cooked_at) } : {}), ...(m.kcal ? { kcal: m.kcal } : {}),
  })).filter((m) => ITEM_CHECKS.meals(m as unknown as Record<string, unknown>));
  const mealTemplates: MealTemplate[] = (r.mealTemplates ?? [])
    .map((t) => ({ id: t.id, spaceId: t.space_id, title: t.title, ingredients: t.ingredients, serves: t.serves, ...(t.method ? { method: t.method } : {}), createdAt: ms(t.created_at) }))
    .filter((t) => ITEM_CHECKS.mealTemplates(t as unknown as Record<string, unknown>));

  const answersByAsk = new Map<string, Record<string, AskAnswer>>();
  for (const x of r.askAnswers ?? []) {
    if (!isAskAnswer(x.answer) || !isTheirOwn(x)) continue;
    answersByAsk.set(x.ask_id, { ...(answersByAsk.get(x.ask_id) ?? {}), [i(x.space_id, x.member_id)]: x.answer });
  }
  // Whoever asked has left: nobody is waiting for the answer.
  const asks: Ask[] = (r.asks ?? []).flatMap((a) => {
    const by = a.created_by ? byMember(a.space_id, a.created_by) : undefined;
    if (!by || !(ASK_KINDS as readonly string[]).includes(a.item_kind) || !a.item_ids?.length) return [];
    return [{
      id: a.id, spaceId: a.space_id, kind: a.item_kind as AskKind, items: a.item_ids, by, at: ms(a.created_at),
      ...(a.starts_at && a.ends_at ? { start: ms(a.starts_at), end: ms(a.ends_at) } : {}), ...(isAskWhy(a.reason) ? { why: a.reason } : {}), ...(answersByAsk.has(a.id) ? { answers: answersByAsk.get(a.id) } : {}),
    }];
  });

  const profile = r.profile ? { name: r.profile.display_name, currency: (r.profile.currency?.trim() || "EUR") as Currency, avatar: cleanAvatar(r.profile.avatar) } : null;
  return { data: { spaces, events: asks.length ? withTaken(events, asks) : events, availability, tasks, shopping, notes, polls, expenses, settlements, budgets, activity, meals, mealTemplates, asks }, me, profile };
}

/* ---------------- local -> rows ---------------- */

export const eventRow = (e: CalEvent): EventRow => ({
  id: e.id, space_id: e.spaceId, title: e.title.slice(0, 120), starts_at: iso(e.start), ends_at: iso(e.end), all_day: e.allDay,
  note: e.note ?? null, from_poll_id: e.fromPollId ?? null,
});

/** My answer to a plan, or null without one. */
export const responseRow = (e: CalEvent, me: MeMap): ResponseRow | null =>
  e.rsvp?.[LOCAL_ME] ? { space_id: e.spaceId, event_id: e.id, member_id: outId(me, e.spaceId, LOCAL_ME), answer: e.rsvp[LOCAL_ME] } : null;

export const availabilityRow = (a: AvailabilityEntry, me: MeMap): AvailabilityRow => ({
  id: a.id, space_id: a.spaceId, member_id: outId(me, a.spaceId, a.memberId), starts_at: iso(a.start), ends_at: iso(a.end), status: a.status,
  // Sent only when there is one, so free/busy keeps syncing before the label column exists.
  ...(a.label ? { label: a.label.slice(0, 24) } : {}),
});

export const taskRow = (t: Task, me: MeMap): TaskRow => ({
  id: t.id, space_id: t.spaceId, title: t.title.slice(0, 120), due_on: t.due ?? null, assignee_id: t.assignee ? outId(me, t.spaceId, t.assignee) : null, done: t.done,
  // only sent for repeating tasks, so plain tasks keep syncing before the repeat column exists
  ...(t.repeat ? { repeat: { ...t.repeat, ...(t.repeat.rotate ? { rotate: t.repeat.rotate.map((id) => outId(me, t.spaceId, id)) } : {}) } } : {}),
  // a reminder can turn from yearly into once, so it always says which (WCW-224)
  ...(remindOf(t) ? { remind: remindOf(t), ...(t.repeat ? {} : { repeat: null }) } : {}),
  ...detailColumns(t),
  done_at: t.doneAt ? iso(t.doneAt) : null, edited_at: t.editedAt ? iso(t.editedAt) : null,
});
/** Columns a database without the to-do part of WCW-103 doesn't have: dropped on upload there. */
export const TASK_WHO_COLUMNS = ["done_at", "edited_at"] as const;

/**
 * Detail columns (WCW-058), always sent so that clearing a field reaches the
 * other devices. created_by is stamped by the server, never sent.
 */
export function detailColumns(t: Task): Required<Pick<TaskRow, "kind" | "due_time" | "minutes" | "place" | "note" | "is_private">> {
  const d = clean(t as unknown as Record<string, unknown> & { due?: string });
  return { kind: d.kind ?? null, due_time: d.time ?? null, minutes: d.time ? d.mins ?? null : null, place: d.place ?? null, note: d.note ?? null, is_private: !!d.private };
}
export const DETAIL_COLUMNS = ["kind", "due_time", "minutes", "place", "note", "is_private"] as const;

export const shopRow = (x: ShopItem): ShopRow => ({
  id: x.id, space_id: x.spaceId, title: x.title.slice(0, 120), qty: x.qty?.slice(0, 20) ?? null, done: x.done,
  done_at: x.done && x.doneAt ? iso(x.doneAt) : null, edited_at: x.editedAt ? iso(x.editedAt) : null,
});
/** Columns a database without the WCW-103 migration doesn't have: dropped on upload there. */
export const SHOP_WHO_COLUMNS = ["done_at", "edited_at"] as const;
/** Only my own entries are uploaded; the database fills in member_id from the signed-in account. */
export const activityRow = (a: Activity): ActivityRow => ({
  id: a.id, space_id: a.spaceId, list: a.list, item_id: a.itemId, title: a.title.slice(0, 120), action: a.action, at: iso(a.at),
  ...(a.was ? { was: a.was.slice(0, 120) } : {}),
});
export const noteRow = (n: Note): NoteRow => ({ id: n.id, space_id: n.spaceId, body: n.text.slice(0, 4000) });

export function pollRows(p: Poll, me: MeMap): { poll: PollRow; options: PollOptionRow[]; votes: PollVoteRow[] } {
  return {
    poll: { id: p.id, space_id: p.spaceId, question: p.question.slice(0, 120), closes_on: p.deadline ?? null, confirmed_option_id: p.confirmedOptionId ?? null, event_id: p.eventId ?? null,
      // only sent when on, so a database without the column still takes ordinary polls
      ...(p.hidden ? { hide_votes: true } : {}) },
    options: p.options.map((o, position) => ({
      id: o.id, space_id: p.spaceId, poll_id: p.id, label: o.label.slice(0, 80), starts_at: o.start ? iso(o.start) : null, ends_at: o.start && o.end ? iso(o.end) : null, position,
    })),
    // Mine alone: everybody votes on their own phone, or from the poll's link (WCW-256).
    votes: p.options.filter((o) => o.votes.includes(LOCAL_ME)).map((o) => ({ space_id: p.spaceId, option_id: o.id, member_id: outId(me, p.spaceId, LOCAL_ME) })),
  };
}

/** Arguments for the save_expense RPC (expense + shares in one transaction). */
export const expenseArgs = (e: Expense, me: MeMap) => ({
  p_id: e.id, p_space: e.spaceId, p_title: e.title.slice(0, 80), p_paid_by: outId(me, e.spaceId, e.paidBy), p_currency: e.currency,
  p_total: e.totalMinor, p_spent_on: e.date, p_shares: e.shares.map((s) => ({ member_id: outId(me, e.spaceId, s.memberId), amount_minor: s.amountMinor })),
});

/** Arguments for save_cost (WCW-217): the same cost, plus "my treat" and the plan it came from. */
export const costArgs = (e: Expense, me: MeMap) => ({ ...expenseArgs(e, me), p_treat: !!e.treat, p_event: e.eventId ?? null });

export const settlementRow = (s: Settlement, me: MeMap): SettlementRow => ({
  id: s.id, space_id: s.spaceId, from_member: outId(me, s.spaceId, s.from), to_member: outId(me, s.spaceId, s.to), currency: s.currency, amount_minor: s.amountMinor, settled_on: s.date,
});

export function budgetOf(b: BudgetRow): Budget {
  const categories = Array.isArray(b.categories) && b.categories.length ? safeCategories(b.categories) : undefined;
  const goals = Array.isArray(b.goals) ? safeGoals(b.goals, categories ?? []) : [];
  return {
    id: b.space_id, spaceId: b.space_id, currency: b.currency.trim() as Currency, monthlyMinor: Number(b.monthly_minor), updatedAt: ms(b.updated_at),
    ...(categories ? { categories } : {}), ...(goals.length ? { goals } : {}),
  };
}
export const budgetRow = (b: Budget): BudgetRow => ({
  space_id: b.spaceId, currency: b.currency, monthly_minor: b.monthlyMinor, categories: b.categories ?? [],
  // only once this device knows of goals (or took them away): a budget changed before the first download must not clear someone else's
  ...(b.goals ? { goals: b.goals } : {}),
});
/** Columns a database without the later budget migrations doesn't have (WCW-227, WCW-082): dropped on upload there. */
export const BUDGET_LATER_COLUMNS = ["goals", "categories"] as const;

export const mealRow = (m: Meal, me: MeMap): MealRow => ({
  id: m.id, space_id: m.spaceId, event_id: m.eventId ?? null, meal_date: m.date, title: m.title.slice(0, 120), source: m.source ?? null,
  portions: m.portions.map((p) => ({ ...p, memberId: outId(me, m.spaceId, p.memberId) })), ingredients: m.ingredients, listed: m.listed,
  cooks: m.cooks?.map((x) => outId(me, m.spaceId, x)) ?? null, cooked_at: m.cookedAt ? iso(m.cookedAt) : null, kcal: m.kcal ?? null, expense_id: m.expenseId ?? null,
});
export const mealTemplateRow = (t: MealTemplate): MealTemplateRow => ({
  id: t.id, space_id: t.spaceId, title: t.title.slice(0, 120), ingredients: t.ingredients, serves: t.serves, method: t.method?.slice(0, 2000) ?? null,
});

/** A question goes up once and is never changed; the time it was asked is the database's. */
export const askRow = (a: Ask): AskRow => ({
  id: a.id, space_id: a.spaceId, item_kind: a.kind, item_ids: a.items, starts_at: a.start ? iso(a.start) : null, ends_at: a.start && a.end ? iso(a.end) : null,
  ...(a.why && a.start ? { reason: a.why } : {}), // only when there is one, so that every other question goes up before the column exists
});
/** My answer to somebody's question, or null without one. */
export const askAnswerRow = (a: Ask, me: MeMap): AskAnswerRow | null =>
  a.answers?.[LOCAL_ME] ? { space_id: a.spaceId, ask_id: a.id, member_id: outId(me, a.spaceId, LOCAL_ME), answer: a.answers[LOCAL_ME] } : null;

/** Categories from the cloud, kept only if well formed (another device may run an older or newer release). */
function safeCategories(xs: unknown[]): BudgetCategory[] {
  const ok = xs.filter((c): c is BudgetCategory => !!c && typeof c === "object" && typeof (c as BudgetCategory).id === "string" && typeof (c as BudgetCategory).name === "string" && Number.isSafeInteger((c as BudgetCategory).plannedMinor) && (c as BudgetCategory).plannedMinor >= 0);
  try { return cleanCategories(ok); } catch { return []; }
}

/** The same for spend goals: what this app can't read, or whose line is gone, is left out. */
const safeGoals = (xs: unknown[], lines: readonly BudgetCategory[]): SpendGoal[] =>
  cleanGoals(xs.filter((g): g is SpendGoal => !!g && typeof g === "object" && typeof (g as SpendGoal).id === "string" && ["string", "undefined"].includes(typeof (g as SpendGoal).line)), lines);

/* ---------------- ids ---------------- */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);
