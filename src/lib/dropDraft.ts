/**
 * The card for a typed line (Wave 1, slice 1, WCW-259): what was read, with what was tapped on the card over it, and the
 * one place that stores it. Nothing is stored before `saveDraft`, which only the card's button calls. The best time comes
 * from the same rule as Find time (`bestSlot`), and a plan is saved the one way plans are saved (`addPlan`).
 */
import { bestSlot, freeSlots, slotState, type Slot } from "./bestSlot";
import { atLocal, dayBounds, endsTooEarly, fmtDateShort, fmtDayShort, fmtTime, fmtTimeRange, hhmmFromMs, intervalFrom, isoFromMs } from "./dates";
import { spaceCurrency, splitBetween } from "./domain/costs";
import type { Drop, DropAnswer, DropKind } from "./domain/drop";
import { formatMoney, parseAmountMinor, splitEqually, type Currency, type Share } from "./domain/money";
import { canAnswer, notJoined } from "./domain/people";
import type { RepeatUnit } from "./domain/repeat";
import type { RepeatPick } from "./domain/quickEntry";
import { formatLocale, tr, trn } from "./i18n";
import { addPlan } from "./savePlan";
import { actions, getState, ME, spaceById, type Member, type Space, type State } from "./store";

const HOUR = 3_600_000;

/** What was tapped or typed on the card. It wins over the line until the line says something else about it. */
export interface DropPicks {
  kind?: DropKind;
  title?: string;
  /** null: no day. */
  date?: string | null;
  from?: string;
  to?: string;
  allDay?: boolean;
  spaceId?: string;
  /** Things to buy, as in the field: "Milk, eggs". */
  items?: string;
  answers?: string[];
  amount?: string;
  currency?: Currency;
  /** null: nobody in particular, and just once. */
  who?: null;
  repeat?: null;
}

export interface Option { label: string; start?: number; end?: number }
export interface Draft {
  kind: DropKind;
  sure: boolean;
  title: string;
  space?: Space;
  /** A plan's first day, a task's day, the day of a cost. */
  date?: string;
  allDay: boolean;
  start?: number;
  end?: number;
  slot?: Slot;
  /** The nearest time everybody shares, when the plan's own isn't one. */
  other?: Slot;
  repeat?: RepeatPick;
  /** The last of several whole days, as typed. */
  until?: string;
  /** Nobody said a day: the card found one. */
  dayFound?: boolean;
  /** The day is still to be said (a birthday). */
  needsDay?: boolean;
  /** "Every Tuesday", and a plan is only one of them. */
  onlyOnce?: boolean;
  /** Whose task it is, or who paid. */
  who?: string;
  time?: string;
  items: string[];
  options: Option[];
  amount: string;
  minor: number | null;
  currency: Currency;
  shares: Share[];
  /** Who can answer it on their own phone. */
  askable: string[];
  /** Whose name is here and who hasn't joined: they can vote through a link. */
  waiting: Member[];
}

export interface DraftContext {
  now: number;
  /** This build has accounts, so somebody else can answer (`cloudEnabled`). */
  canJoin: boolean;
  /** Where new things go. */
  spaceId: string;
  /** The day in view when + was tapped. */
  day?: string;
  /** A task there can have a time of its own (Pro). */
  canDetail?: boolean;
  /** Names that are on this device only (`useSyncStatus`). */
  onlyHere?: readonly string[];
}

const RULE: Record<RepeatPick, { every: RepeatUnit; interval: number }> = {
  day: { every: "day", interval: 1 }, week: { every: "week", interval: 1 }, "2week": { every: "week", interval: 2 }, month: { every: "month", interval: 1 },
};
export const ruleOf = (r: RepeatPick) => RULE[r];
const capital = (t: string) => t.charAt(0).toLocaleUpperCase() + t.slice(1);
const listed = (text: string) => text.split(/\n|,/).map((x) => x.trim()).filter(Boolean);
/** One moment as an answer to vote for, as Find time writes it. */
export const timeOption = (w: { start: number; end: number }): Option => ({ label: `${fmtDayShort(w.start)} ${fmtTimeRange(w.start, w.end)}`, start: w.start, end: w.end });

function optionOf(a: DropAnswer): Option {
  if (!a.date) return { label: a.label };
  if (!a.from) return { label: a.label ? `${a.label}, ${fmtDateShort(a.date)}` : fmtDateShort(a.date) };
  const start = atLocal(a.date, a.from), w = { start, end: a.to ? intervalFrom(a.date, a.from, a.to).end : start + 2 * HOUR };
  const o = timeOption(w);
  return a.label ? { ...o, label: `${a.label}, ${o.label}` } : o;
}

export function draftOf(s: State, line: Drop, picks: DropPicks, ctx: DraftContext): Draft {
  // Another type than the line's own: with what that one left out.
  const read: Drop = picks.kind && picks.kind !== line.kind && line.plain ? { ...line, ...line.plain } : line;
  const kind = picks.kind ?? read.kind, today = isoFromMs(ctx.now);
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const wanted = spaceById(s, picks.spaceId ?? ctx.spaceId) ?? s.spaces[0];
  // Nobody votes in a personal space.
  const space = kind === "poll" && wanted?.kind === "personal" ? shared[0] : wanted;
  const others = space?.kind === "personal" ? [] : (space?.members ?? []).filter((m) => m.id !== ME);
  const canSay = others.filter((m) => canAnswer(space, m.id, ctx.canJoin)).map((m) => m.id);
  const isMember = (id: string | undefined) => !!id && !!space?.members.some((m) => m.id === id);
  const who = picks.who === null || !isMember(read.who) ? undefined : read.who;
  const repeat = picks.repeat === null ? undefined : read.repeat;
  const title = (picks.title ?? read.title).trim();
  const out: Draft = {
    kind, sure: read.sure || picks.kind !== undefined, title, space, allDay: false, items: [], options: [],
    amount: picks.amount ?? read.amount ?? "", minor: null, currency: picks.currency ?? read.currency ?? spaceCurrency(s.expenses, space?.id ?? "", s.profile.currency), shares: [],
    askable: canSay, waiting: space && space.kind !== "personal" && ctx.canJoin ? notJoined(space) : [],
  };
  if (picks.title === undefined) out.title = capital(title);

  switch (kind) {
    case "event": {
      const date = picks.date ?? read.date ?? ctx.day;
      if (read.repeat) out.onlyOnce = true;
      const allDay = picks.allDay ?? (!!read.allDay || (!!read.until && !read.from));
      if (allDay) {
        const first = date ?? today, last = read.until && (!picks.date || picks.date === read.date) && read.until > first ? read.until : first;
        if (read.needsDay && !date) return { ...out, needsDay: true, allDay };
        return { ...out, date: first, ...(last > first ? { until: last } : {}), allDay, start: dayBounds(first).rangeStart, end: dayBounds(last).rangeEnd };
      }
      if (!space) return out;
      const { slot, other } = bestSlot(s, space, {
        date: date ?? today, within: picks.date ? undefined : date ? read.within : 7,
        from: picks.from ?? read.from, to: picks.from ? picks.to : read.to, usual: read.usual,
      }, ctx.now);
      return { ...out, date: isoFromMs(slot.start), ...(date ? {} : { dayFound: true }), start: slot.start, end: slot.end, slot, other };
    }
    case "task": {
      const date = picks.date === null ? undefined : picks.date ?? read.date ?? ctx.day ?? (repeat ? today : undefined);
      const time = read.from && date ? read.from : undefined;
      if (time && !ctx.canDetail && picks.title === undefined && out.title) out.title = `${out.title}, ${fmtTime(atLocal(date!, time))}`;
      return { ...out, date, repeat, who, ...(time && ctx.canDetail ? { time } : {}), askable: who && who !== ME ? canSay.filter((id) => id === who) : canSay };
    }
    case "shopping": {
      const items = picks.items !== undefined ? listed(picks.items) : read.items?.length ? read.items : listed(out.title);
      return { ...out, items: picks.items !== undefined ? items : items.map(capital) };
    }
    case "poll": {
      const own = (read.answers ?? []).map(optionOf);
      const given = own.length ? own : read.yesNo ? [{ label: tr("Yes") }, { label: tr("No") }] : [];
      const options = picks.answers ? picks.answers.map((label) => given.find((o) => o.label === label) ?? { label }) : given;
      // "Dinner Fri 7pm, pizza or sushi?": the evening is settled and belongs to the question.
      if (picks.title === undefined && out.title && read.dayOut && read.date) out.title += `, ${fmtDateShort(read.date)}${read.from ? `, ${fmtTime(atLocal(read.date, read.from))}` : ""}`;
      if (picks.title === undefined && out.title && !/\?$/.test(out.title)) out.title += "?";
      return { ...out, options };
    }
    case "expense": {
      const minor = parseAmountMinor(out.amount), date = picks.date ?? read.date ?? today;
      const among = space ? splitBetween(space.members, ME, ctx.onlyHere ?? []) : [ME];
      const shares = minor && minor > 0 ? splitEqually(minor, among) : [];
      return { ...out, date, minor, who, shares, askable: canSay.filter((id) => among.includes(id)) };
    }
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Typing on: what the line now says about something takes over from what was tapped for it; the rest of the taps stay. */
export function keepPicks(picks: DropPicks, was: Drop, is: Drop): DropPicks {
  const next = { ...picks };
  const drop = (...keys: (keyof DropPicks)[]) => { for (const k of keys) delete next[k]; };
  if (was.kind !== is.kind) drop("kind");
  if (was.title !== is.title) drop("title");
  if (!same(was.items, is.items) || was.title !== is.title) drop("items");
  if (was.date !== is.date) drop("date");
  if (was.from !== is.from || was.to !== is.to || was.allDay !== is.allDay) drop("from", "to", "allDay");
  if (!same(was.answers, is.answers)) drop("answers");
  if (was.amount !== is.amount) drop("amount");
  if (was.currency !== is.currency) drop("currency");
  if (was.who !== is.who) drop("who");
  if (was.repeat !== is.repeat) drop("repeat");
  return next;
}

export interface Missing { field: "title" | "answers" | "amount" | "time" | "space"; message: string }
/** What is still missing, and where; undefined when it can be saved. */
export function missingIn(d: Draft): Missing | undefined {
  const at = (field: Missing["field"], message: string): Missing => ({ field, message });
  switch (d.kind) {
    case "event": return !d.title ? at("title", tr("Give the plan a name.")) : d.needsDay ? at("time", tr("Pick the day.")) : !d.allDay && endsTooEarly(hhmmFromMs(d.start!), hhmmFromMs(d.end!)) ? at("time", tr("End after it starts (or before 06:00 for overnight).")) : undefined;
    case "task": return d.title ? undefined : at("title", tr("What needs doing?"));
    case "shopping": return d.items.length ? undefined : at("title", tr("Type at least one item."));
    case "poll": return !d.space ? at("space", tr("Polls are for shared spaces. Create one in Spaces first.")) : !d.title ? at("title", tr("Ask a question.")) : d.options.filter((o) => o.label.trim()).length < 2 ? at("answers", tr("Add at least two options.")) : undefined;
    case "expense": return !d.title ? at("title", tr("What was it for?")) : d.minor === null ? at("amount", tr("Enter an amount like 12,50 or 12.50.")) : d.minor <= 0 ? at("amount", tr("Enter an amount above zero.")) : undefined;
  }
}

/** The times a link asks about: the plan's own, then up to two that could be instead. Never one when somebody here is busy. */
export function linkTimes(s: State, d: Draft, now: number): { start: number; end: number }[] {
  const w = { start: d.start!, end: d.end! };
  const later = d.space ? sameHours(w).filter((x) => slotState(s, d.space!, x).kind !== "busy") : [];
  const more = [...(d.other ? [d.other] : []), ...(d.space ? freeSlots(s, d.space, { near: w, now }) : []), ...later];
  return [w, ...more].map(({ start, end }) => ({ start, end })).filter((x, i, all) => all.findIndex((y) => y.start === x.start) === i).slice(0, 3);
}

export interface Dropped { kind: DropKind; ids: string[]; message: string; href: string; undo: () => void; /** Where you land to see it, as with the forms. */ landOn?: string; receipt?: string; /** A poll whose link goes out next. */ poll?: string }

/** Stores it. `ask`: the others are asked about it. `byLink`: a plan becomes a poll of times, for somebody who can only answer through a link. */
export function saveDraft(d: Draft, ask: boolean, byLink = false, now = Date.now()): Dropped {
  const spaceId = d.space?.id ?? "", asks = ask && d.askable.length > 0;
  const asking = (items: string[], kind: DropKind = d.kind) => (asks ? actions.ask({ spaceId, kind, items }) : undefined);
  const back = (askId: string | undefined, undo: () => void) => () => { if (askId) actions.unask(askId); undo(); };
  switch (d.kind) {
    case "event": {
      const w = { start: d.start!, end: d.end! }, href = `/app/calendar?date=${isoFromMs(w.start)}`;
      if (byLink && !d.allDay) {
        const id = actions.addPoll(spaceId, `${d.title.replace(/\?$/, "")}?`, linkTimes(getState(), d, now).map(timeOption));
        const first = getState().polls.find((p) => p.id === id)?.options[0];
        if (first) actions.toggleVote(id, first.id);
        return { kind: "poll", ids: [id], poll: id, message: tr("Poll added"), href: `/app/space?id=${spaceId}&tab=polls`, undo: back(asking([id], "poll"), () => actions.deletePoll(id)) };
      }
      const id = addPlan({ spaceId, title: d.title, allDay: d.allDay, ...w, ...(asks ? { rsvp: { [ME]: "going" } } : {}) });
      return { kind: "event", ids: [id], message: tr("“{title}” is in the calendar", { title: d.title }), href, undo: back(asking([id]), () => actions.deleteEvent(id)) };
    }
    case "task": {
      const id = actions.addTask(spaceId, d.title, d.date, d.who, d.repeat ? RULE[d.repeat] : undefined, d.time ? { time: d.time } : {});
      return { kind: "task", ids: [id], message: tr("Added “{title}”", { title: d.title }), href: `/app/space?id=${spaceId}&tab=tasks`, undo: back(asking([id]), () => actions.unadd("tasks", [id])) };
    }
    case "shopping": {
      const ids = actions.addShopping(spaceId, d.items);
      return { kind: "shopping", ids, message: ids.length === 1 ? tr("Added “{title}”", { title: d.items[0] }) : trn(ids.length, "{n} item added", "{n} items added"), href: `/app/space?id=${spaceId}&tab=shopping`, undo: back(asking(ids), () => actions.unaddShopping(ids)) };
    }
    case "poll": {
      const id = actions.addPoll(spaceId, d.title, d.options);
      return { kind: "poll", ids: [id], ...(byLink ? { poll: id } : {}), message: tr("Poll added"), href: `/app/space?id=${spaceId}&tab=polls`, undo: back(asking([id]), () => actions.deletePoll(id)) };
    }
    case "expense": {
      const paidBy = d.who ?? ME, totalMinor = d.minor ?? 0;
      const id = actions.addExpense({ spaceId, title: d.title, paidBy, currency: d.currency, totalMinor, shares: d.shares, date: d.date! });
      const said = { title: d.title, amount: formatMoney({ amountMinor: totalMinor, currency: d.currency }, formatLocale()) };
      const message = d.shares.length > 1 ? tr("“{title}”, {amount}, split between {n}", { ...said, n: d.shares.length }) : tr("“{title}”, {amount}, not split", said);
      return { kind: "expense", ids: [id], landOn: id, message, href: `/app/space?id=${spaceId}&tab=money`, undo: back(asking([id]), () => actions.deleteExpense(id)) };
    }
  }
}

/** The same hours on the next two days, when nobody has said when they are free: something to choose from. */
const sameHours = (w: { start: number; end: number }) => [1, 2].map((n) => { const day = isoFromMs(w.start + n * 24 * HOUR), start = atLocal(day, hhmmFromMs(w.start)); return { start, end: start + (w.end - w.start) }; });
