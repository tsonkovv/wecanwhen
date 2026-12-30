/**
 * Low-battery day (Wave 1, slice 2, WCW-260): one tap on Today, and the app proposes a lighter day. What can wait goes to
 * a quieter day, tonight's plan gets a thirty-minute version or the next time everybody has, and the sleep after a night
 * shift is kept free. Nothing changes before my yes; a plan of ours needs theirs too, so it is asked about and not moved.
 * `putBack` takes all of it back in one go.
 *
 * It proposes from what the planner knows already (`sharedWindows`, `recoveryAfter`), so it never offers a time that Find
 * time wouldn't.
 */
import { freeSlots } from "./bestSlot";
import { noteClash } from "./clashSeen";
import { cloudEnabled } from "./cloud/client";
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { ASK_DAYS, openOffers, whoDecides } from "./domain/asks";
import { fold } from "./domain/dayWords";
import { canAnswer } from "./domain/people";
import { minus, recoveryAfter } from "./domain/recovery";
import { remindOf } from "./domain/remind";
import { clean } from "./domain/taskDetails";
import { byWhen, localHour, plansDuring, sharedWindows, slotIn, taskWhen } from "./plan";
import { changePlan } from "./savePlan";
import { actions, getState, ME, type CalEvent, type State, type Task } from "./store";

export interface Hours { start: number; end: number }
export type PlanChoice = "short" | "later" | "keep";
export interface LightTask { id: string; spaceId: string; title: string; time?: string; /** Ticked before I look. */ waits: boolean }
export interface LightPlan extends Hours {
  id: string; spaceId: string; title: string;
  /** Thirty minutes of it. */
  short?: Hours;
  /** The next time everybody has; my own plan: the same hours on the quieter day. */
  later?: Hours;
  /** Who has to say yes first. Nobody: it is mine to move, or nobody else in it can answer here. */
  asks: string[];
  /** Nobody else is in it. */
  alone: boolean;
  choice: PlanChoice;
}
export interface Lighter {
  tasks: LightTask[];
  /** The quieter day. */
  to: string;
  plans: LightPlan[];
  sleep?: Hours & { spaceIds: string[] };
  /** No plan tonight: when we are next all free. */
  next?: Hours & { spaceId: string };
}
export interface Choice { tasks: string[]; to: string; plans: Record<string, PlanChoice>; sleep: boolean; /** The others read why. */ tells: boolean }
/** What was done, and all that is needed to take it back. */
export interface LowDay {
  day: string;
  at: number;
  tasks: { id: string; from: string; to: string }[];
  plans: { id: string; ask?: string; was: Hours; to: Hours }[];
  /** The busy hours put in for sleep. */
  rest: string[];
  sleep?: Hours;
}

const HOUR = 3_600_000, MIN = 60_000, DAY = 24 * HOUR;
export const SHORT_MS = 30 * MIN;
/** A day with more than this waiting for me is full. */
const FULL = 3;
/** As long as this, busy hours are a shift. */
const SHIFT = 5 * HOUR;
const LOOK_DAYS = 14;
/** The night belongs to its evening. */
const nightEnds = (day: string) => atLocal(addDays(day, 1), "05:00");
const isAt = (e: Hours, w: Hours) => e.start === w.start && e.end === w.end;
const meets = (a: Hours, b: Hours) => a.start < b.end && a.end > b.start;

/**
 * Words that mean today is the day: money that is due, medicine, an appointment, the bins the lorry comes for. English,
 * Czech, Polish, Ukrainian and Bulgarian, by how the word begins; with "." it is the whole word. A wrong guess is one tap.
 */
const TODAY = new RegExp(`(?<!\\p{L})(?:${fold([
  "pay. rent. bill. bills. invoice tax. taxes. deadline medicine medication pill. pills. bin. bins. trash garbage rubbish doctor dentist vet.",
  "zaplat platb najem ucet. ucty. faktur dan. dane. lek. leky. popelnic kos. odpad doktor lekar zubar veterin",
  "zaplac oplac czynsz rachun podat termin lekarstw leki. tabletk smiec. smieci. kosz. dentyst",
  "оплат заплат оренд рахун податк ліки. таблет сміт лікар стоматолог ветеринар",
  "платя. плати. плащ наем. наема. сметка. сметки. данък лекарств хапче боклук лекар зъболекар",
].join(" ")).split(" ").join("|").replaceAll(".", "(?!\\p{L})")})`, "u");

/** Whether a task may wait: nothing says that today is its day. */
export function canWait(t: Task): boolean {
  const d = clean(t as unknown as Record<string, unknown> & { due?: string });
  return !d.time && !(d.kind && d.kind !== "home" && d.kind !== "errand") && !remindOf(t) && t.repeat?.every !== "day" && !TODAY.test(fold(t.title));
}

const isMine = (s: State, t: Task) => !t.done && !!t.due && (t.assignee === ME || (!t.assignee && s.spaces.some((x) => x.id === t.spaceId)));
const myBusy = (s: State) => s.availability.filter((a) => a.memberId === ME && a.status === "busy" && s.spaces.some((x) => x.id === a.spaceId));

/** The next day without a shift, or the sleep after one, and with room on it; else the one with the least to do; else tomorrow. */
function quieterDay(s: State, today: string): string {
  const busy = myBusy(s).filter((a) => a.end - a.start >= SHIFT);
  const taken = [...busy, ...recoveryAfter(busy, localHour)];
  const days = Array.from({ length: 6 }, (_, i) => addDays(today, i + 1)).filter((d) => !taken.some((x) => meets(x, { start: atLocal(d, "05:00"), end: nightEnds(d) })));
  const count = (d: string) => s.tasks.filter((t) => isMine(s, t) && t.due === d).length;
  return days.find((d) => count(d) < FULL) ?? [...days].sort((a, b) => count(a) - count(b))[0] ?? addDays(today, 1);
}

/** The next sleep after a night shift of mine, where nothing is marked over it yet. */
function nextSleep(s: State, now: number): Lighter["sleep"] {
  const found = s.spaces.flatMap((sp) => {
    const busy = myBusy(s).filter((a) => a.spaceId === sp.id);
    return recoveryAfter(busy, localHour).filter((r) => r.end > now && r.start < now + DAY && minus(r, busy).some((x) => x.end - x.start > HOUR)).map((r) => ({ ...r, spaceId: sp.id }));
  }).sort((a, b) => a.start - b.start);
  return found.length ? { start: found[0].start, end: found[0].end, spaceIds: found.filter((x) => isAt(x, found[0])).map((x) => x.spaceId) } : undefined;
}

/** What could go, and what the app would pick. Changes nothing. */
export function lighterDay(s: State, now: number, canJoin = cloudEnabled): Lighter {
  const today = isoFromMs(now), evening = nightEnds(today), to = quieterDay(s, today), sleep = nextSleep(s, now);
  const inSleep = (w: Hours | null) => !!w && !!sleep && meets(w, sleep);

  const tasks = s.tasks.filter((t) => isMine(s, t) && t.due! <= today).sort(byWhen).map((t): LightTask => {
    const { time, kind } = clean(t as unknown as Record<string, unknown> & { due?: string });
    const waits = canWait(t) || (inSleep(taskWhen(t)) && (!kind || kind === "home" || kind === "errand") && canWait({ ...t, time: undefined }));
    return { id: t.id, spaceId: t.spaceId, title: t.title, ...(time ? { time } : {}), waits };
  });

  const asked = (e: CalEvent) => openOffers(s, e, now).some((o) => o.by === ME);
  const plans = s.events
    .filter((e) => !e.allDay && e.start > now && e.end > e.start && e.rsvp?.[ME] !== "no" && (e.start < evening || inSleep(e)) && !asked(e))
    .sort((a, b) => a.start - b.start)
    .flatMap((e): LightPlan[] => {
      const sp = s.spaces.find((x) => x.id === e.spaceId);
      if (!sp) return [];
      const others = sp.members.filter((m) => m.id !== ME), asks = whoDecides(s, e.id, ME, others.filter((m) => canAnswer(sp, m.id, canJoin)).map((m) => m.id));
      const short = e.end - e.start > SHORT_MS && !inSleep(e) ? { start: e.start, end: e.start + SHORT_MS } : undefined;
      const same = atLocal(to, hhmmFromMs(e.start));
      const later = others.length
        ? freeSlots(s, sp, { near: e, now, exceptId: e.id, max: LOOK_DAYS + 1 }).find((x) => x.start >= evening && !inSleep(x))
        : plansDuring(s, sp.id, same, same + e.end - e.start, e.id).length ? undefined : { start: same, end: same + e.end - e.start };
      if (!short && !later) return [];
      // Tired is one of two: worth a question. One of five doesn't cut the evening for the others, what is mine alone I know
      // best, and somebody who can't answer here hasn't said yes.
      const choice = inSleep(e) ? (later && (asks.length || !others.length) ? "later" : "keep") : others.length === 1 && asks.length ? (short ? "short" : "later") : "keep";
      return [{ id: e.id, spaceId: e.spaceId, title: e.title, start: e.start, end: e.end, ...(short ? { short } : {}), ...(later ? { later } : {}), asks, alone: !others.length, choice }];
    });

  const next = plans.length ? undefined : s.spaces.filter((x) => x.kind !== "personal" && x.members.length > 1).flatMap((x) => {
    const [w] = sharedWindows(s, x, { from: evening, to: evening + LOOK_DAYS * DAY, minMs: HOUR });
    return w ? [{ ...slotIn(s, x.id, w), spaceId: x.id }] : [];
  }).sort((a, b) => a.start - b.start)[0];

  return { tasks, to, plans, ...(sleep ? { sleep } : {}), ...(next ? { next } : {}) };
}

/** There is something to make lighter. */
export const hasMore = (l: Lighter) => l.tasks.length > 0 || l.plans.length > 0 || !!l.sleep;

/** What is ticked when the card opens. */
export const suggested = (l: Lighter): Choice => ({
  tasks: l.tasks.filter((t) => t.waits).map((t) => t.id), to: l.to, plans: Object.fromEntries(l.plans.map((p) => [p.id, p.choice])), sleep: !!l.sleep, tells: true,
});
/** Where a choice takes a plan; undefined: it stays. */
export const goesTo = (p: LightPlan, c: PlanChoice | undefined): Hours | undefined => (c === "short" ? p.short : c === "later" ? p.later : undefined);

/** My yes. Tasks and my own hours change now; a plan somebody else is in is only asked about. */
export function makeLighter(l: Lighter, c: Choice, now: number): LowDay {
  const today = isoFromMs(now), s = getState();
  const tasks = s.tasks.filter((t) => c.tasks.includes(t.id) && !t.done && t.due && t.due !== c.to).map((t) => ({ id: t.id, from: t.due!, to: c.to }));
  if (tasks.length) actions.moveTasks(tasks.map((t) => ({ id: t.id, due: t.to })), { at: now });

  const rest = l.sleep && c.sleep ? actions.addAvailabilityMany(l.sleep.spaceIds.map((spaceId) => ({ spaceId, memberId: ME, start: l.sleep!.start, end: l.sleep!.end, status: "busy" as const }))) : [];
  const plans = l.plans.flatMap((p): LowDay["plans"] => {
    const to = goesTo(p, c.plans[p.id]), e = getState().events.find((x) => x.id === p.id);
    if (!e) return [];
    // It lies in the hours just marked for sleep: that is known, so it is no news on Today.
    if (rest.length && l.sleep && meets(e, l.sleep)) noteClash(e);
    // Moved meanwhile: what was chosen here was about another time.
    if (!to || !isAt(e, p)) return [];
    const was = { start: e.start, end: e.end };
    if (!p.asks.length) { changePlan(e, { ...e, ...to }); return [{ id: p.id, was, to }]; }
    return [{ id: p.id, ask: actions.ask({ spaceId: p.spaceId, kind: "event", items: [p.id], ...to, ...(c.tells ? { why: "low_battery" as const } : {}) }), was, to }];
  });
  return { day: today, at: now, tasks, plans, rest, ...(rest.length && l.sleep ? { sleep: { start: l.sleep.start, end: l.sleep.end } } : {}) };
}

/**
 * All of it back in one tap. What somebody has done, moved or deleted since stays as they left it. A plan that is at the
 * new time by now goes back to the old one, and the others are asked again: their yes was to the shorter evening.
 */
export function putBack(d: LowDay): void {
  const s = getState();
  const tasks = d.tasks.filter((x) => s.tasks.some((t) => t.id === x.id && !t.done && t.due === x.to));
  if (tasks.length) actions.moveTasks(tasks.map((x) => ({ id: x.id, due: x.from })), { since: d.at });
  if (d.rest.length) actions.deleteAvailabilityMany(d.rest);
  for (const p of d.plans) {
    if (p.ask) actions.unask(p.ask);
    const e = getState().events.find((x) => x.id === p.id);
    if (!e || !isAt(e, p.to)) continue;
    changePlan(e, { ...e, ...p.was });
    if (!p.ask) continue;
    const isAsked = getState().asks.some((a) => a.by === ME && a.kind === "event" && a.items[0] === e.id && !a.start && Date.now() - a.at < ASK_DAYS * DAY);
    if (!isAsked) actions.ask({ spaceId: e.spaceId, kind: "event", items: [e.id] });
  }
}

export type PlanWord = { is: "waiting" | "done" | "gone" | "passed" } | { is: "yes" | "no" | "change"; by?: string };
/** How a plan I asked about stands now. */
export function planWord(s: State, p: LowDay["plans"][number], now: number): PlanWord {
  const e = s.events.find((x) => x.id === p.id);
  if (!e) return { is: "gone" };
  if (!p.ask) return { is: "done" };
  const said = Object.entries(s.asks.find((a) => a.id === p.ask)?.answers ?? {}), of = (a: string) => said.find(([, x]) => x === a)?.[0];
  const by = (a: string) => { const id = of(a); return id ? { by: id } : {}; };
  if (isAt(e, p.to)) return { is: "yes", ...by("yes") };
  if (!isAt(e, p.was)) return { is: "change", ...by("change") };
  if (of("no")) return { is: "no", ...by("no") };
  return { is: p.to.start > now ? "waiting" : "passed" };
}
