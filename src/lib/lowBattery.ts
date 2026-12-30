/**
 * Low-battery day (Wave 1, slice 2, WCW-260): one tap on Today, and the app proposes a lighter day. What can wait goes to
 * a quieter day, tonight's plan gets a thirty-minute version or the next time everybody has, and the sleep after a night
 * shift is kept free. Nothing changes before my yes; a plan of ours needs theirs too, so it is asked about and not moved.
 * `putBack` takes all of it back in one go.
 *
 * It proposes from what the planner knows already (`sharedWindows`, `recoveryAfter`), so it never offers a time that Find
 * time wouldn't.
 */
import { offerTime } from "./askOffer";
import { freeSlots } from "./bestSlot";
import { noteClash } from "./clashSeen";
import { cloudEnabled } from "./cloud/client";
import { addDays, atLocal, hhmmFromMs, isoFromMs } from "./dates";
import { ASK_DAYS, isWanted, openOffers, waitingForMe, whoDecides } from "./domain/asks";
import { fold } from "./domain/dayWords";
import { canAnswer } from "./domain/people";
import { minus, recoveryAfter } from "./domain/recovery";
import { remindOf } from "./domain/remind";
import { clean } from "./domain/taskDetails";
import { busyDuring, byWhen, localHour, plansDuring, sharedWindows, slotIn, taskWhen } from "./plan";
import { forgetBack } from "./lowDay";
import { movePlan } from "./savePlan";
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
  sleep?: Hours & { spaceIds: string[]; /** Plans of mine that lie in it. */ over: { id: string; title: string; start: number }[] };
  /** When we are next all free, after tonight. */
  next?: Hours & { spaceId: string };
  /** A plan I am in right now: too late to ask about it here, but the day isn't light either. */
  running?: { title: string; end: number };
}
export interface Choice { tasks: string[]; to: string; plans: Record<string, PlanChoice>; sleep: boolean; /** The others read why. */ tells: boolean }
/** What was done, and all that is needed to take it back. */
export interface LowDay {
  day: string;
  at: number;
  tasks: { id: string; from: string; to: string; /** Whose it was. */ who?: string }[];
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
 * Words that mean today is the day: money that is due, medicine, an appointment, the bins the lorry comes for, a child, an
 * animal, a meal, and a title that says so itself. English, Czech, Polish, Ukrainian and Bulgarian, by how the word begins;
 * with "." it is the whole word, "_" is a space. Whatever is in here stays unless I tick it, so rather one word too many.
 */
const TODAY = new RegExp(`(?<!\\p{L})(?:${fold([
  "pay. rent. bill. bills. invoice tax. taxes. deadline medicine medication pill. pills. bin. bins. trash garbage rubbish doctor dentist vet.",
  "antibiotic insulin inhaler injection vaccin tablet. tablets. drops. prescription pharmacy recycling kid. kids. child children baby babysit nappy nappies diaper school kindergarten nursery daycare",
  "feed. dog. dogs. puppy cat. cats. kitten today tonight tomorrow last_day birthday cook. dinner supper lunch breakfast flight airport",
  "zaplat platb najem ucet. ucty. faktur dan. dane. lek. leky. popelnic kos. odpad doktor lekar zubar veterin",
  "antibiot inzulin inhalator injekc ockovan tablet prasky. kapky. recept recykl deti. detem. dite. ditet miminko plenk plink skol jesl druzin krouzek krouzku",
  "krmit krmen nakrm pes. psa. psovi. psem. psy. vencit vyvenc stene kocce kock kocic dnes. dneska dnesni vecer zitra zitre posledni_den narozenin svatek obed snidan uvar navar letadl letist odlet",
  "zaplac oplac czynsz rachun podat termin lekarstw leki. tabletk smiec. smieci. kosz. dentyst",
  "antybiot insulin zastrzyk szczepi krople. recept aptek recykl dziec niemowl pieluch szkol przedszkol zlobk zlobek swietlic nakarm karmi pies. psa. psu. psem. psy. szczeni kot. kota. kotu. kotk koty.",
  "dzis. dzisiaj dzisiejsz wieczor jutro jutrzejsz ostatni_dzien urodzin imienin kolacj obiad sniadan ugotuj ugotow gotow samolot lotnisk odlot",
  "оплат заплат оренд рахун податк ліки. таблет сміт лікар стоматолог ветеринар",
  "антибіот інсулін інгалятор укол. щеплен крапл рецепт аптек переробк дітей. діти. дітям. діток дитин дитяч дитсад немовл памперс підгуз школ садок. садка. садочк ясл продовжен",
  "годув нагодув погодув корм собак собац пес. пса. песик цуцен кіт. кота. коту. кішк кішц котик сьогодн ввечер увечер вечір вечор завтра останній_день народжен вечер обід. обіду. снідан приготув зварит літак аеропорт виліт",
  "платя. плати. плащ наем. наема. сметка. сметки. данък лекарств хапче боклук лекар зъболекар",
  "антибиот инсулин инхалатор инжекц ваксин таблетк капки. рецепт аптек рециклир дете. детето деца. децата детск бебе пелен памперс училищ градин ясла",
  "храни. нахрани куче. кучето кучета котка котк котар днес. днешн довечер вечерта вечеря утре. утреш последен_ден рожден именн обяд закуск сготв самолет летищ",
].join(" ")).split(" ").join("|").replaceAll(".", "(?!\\p{L})").replaceAll("_", "\\s+")})`, "u");

/** Whether a task may wait: nothing says that today is its day. */
export function canWait(t: Task): boolean {
  const d = clean(t as unknown as Record<string, unknown> & { due?: string });
  return !d.time && !(d.kind && d.kind !== "home" && d.kind !== "errand") && !remindOf(t) && t.repeat?.every !== "day" && !TODAY.test(fold(t.title));
}

const isMine = (s: State, t: Task) => !t.done && !!t.due && (t.assignee === ME || (!t.assignee && s.spaces.some((x) => x.id === t.spaceId)));
const myBusy = (s: State) => s.availability.filter((a) => a.memberId === ME && a.status === "busy" && s.spaces.some((x) => x.id === a.spaceId));

/** The next day without a shift, the sleep after one or plans for as long, and with room on it; else the one with the least to do; else tomorrow. */
function quieterDay(s: State, today: string): string {
  const busy = myBusy(s).filter((a) => a.end - a.start >= SHIFT);
  const taken = [...busy, ...recoveryAfter(busy, localHour)];
  const planned = (w: Hours) => s.events.filter((e) => !e.allDay && e.rsvp?.[ME] !== "no" && meets(e, w)).reduce((sum, e) => sum + Math.min(e.end, w.end) - Math.max(e.start, w.start), 0);
  const days = Array.from({ length: 6 }, (_, i) => addDays(today, i + 1)).filter((d) => {
    const day = { start: atLocal(d, "05:00"), end: nightEnds(d) };
    return !taken.some((x) => meets(x, day)) && planned(day) < SHIFT;
  });
  const count = (d: string) => s.tasks.filter((t) => isMine(s, t) && t.due === d).length;
  return days.find((d) => count(d) < FULL) ?? [...days].sort((a, b) => count(a) - count(b))[0] ?? addDays(today, 1);
}

/** The next sleep after a night shift of mine, where nothing is marked over it yet. */
function nextSleep(s: State, now: number): Lighter["sleep"] {
  const found = s.spaces.flatMap((sp) => {
    const busy = myBusy(s).filter((a) => a.spaceId === sp.id);
    return recoveryAfter(busy, localHour).filter((r) => r.end > now && r.start < now + DAY && minus(r, busy).some((x) => x.end - x.start > HOUR)).map((r) => ({ ...r, spaceId: sp.id }));
  }).sort((a, b) => a.start - b.start);
  if (!found.length) return undefined;
  const { start, end } = found[0], over = s.events.filter((e) => !e.allDay && e.end > now && e.rsvp?.[ME] !== "no" && meets(e, { start, end })).sort((a, b) => a.start - b.start);
  return { start, end, spaceIds: found.filter((x) => isAt(x, found[0])).map((x) => x.spaceId), over: over.map((e) => ({ id: e.id, title: e.title, start: e.start })) };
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

  // Asked about already: by me, or by somebody who waits for my answer right under this card.
  const theirs = new Set(waitingForMe(s, now, canJoin).filter((v) => v.ask.start).map((v) => v.ask.items[0]));
  const asked = (e: CalEvent) => theirs.has(e.id) || openOffers(s, e, now, canJoin).some((o) => o.by === ME);
  const plans = s.events
    .filter((e) => !e.allDay && e.start > now && e.end > e.start && e.rsvp?.[ME] !== "no" && (e.start < evening || inSleep(e)) && !asked(e))
    .sort((a, b) => a.start - b.start)
    .flatMap((e): LightPlan[] => {
      const sp = s.spaces.find((x) => x.id === e.spaceId);
      if (!sp) return [];
      const others = sp.members.filter((m) => m.id !== ME), asks = whoDecides(s, e.id, ME, others.filter((m) => canAnswer(sp, m.id, canJoin)).map((m) => m.id));
      const short = e.end - e.start > SHORT_MS && !inSleep(e) ? { start: e.start, end: e.start + SHORT_MS } : undefined;
      const same = atLocal(to, hhmmFromMs(e.start)), end = same + e.end - e.start;
      // My own goes to the same hours of the quieter day, when nothing else of mine is there.
      const isTaken = same === e.start || inSleep({ start: same, end }) || plansDuring(s, sp.id, same, end, e.id).length > 0 || s.spaces.some((x) => busyDuring(s, x.id, same, end).some((b) => b.memberId === ME));
      const later = others.length ? freeSlots(s, sp, { near: e, now, exceptId: e.id, max: LOOK_DAYS + 1 }).find((x) => x.start >= evening && !inSleep(x)) : isTaken ? undefined : { start: same, end };
      if (!short && !later) return [];
      // Tired is one of two: worth a question. One of five doesn't cut or move the evening for the others, what is mine alone
      // I know best (but not in my sleep), and somebody who can't answer here hasn't said yes.
      const isOurs = others.length === 1 && asks.length > 0;
      const choice = inSleep(e) ? (later && (isOurs || !others.length) ? "later" : "keep") : isOurs ? (short ? "short" : "later") : "keep";
      return [{ id: e.id, spaceId: e.spaceId, title: e.title, start: e.start, end: e.end, ...(short ? { short } : {}), ...(later ? { later } : {}), asks, alone: !others.length, choice }];
    });

  // The other day tonight's plan could go to is that time already; else the next one that is long enough to meet.
  const moved = plans.filter((p) => p.later && !p.alone).map((p) => ({ ...p.later!, spaceId: p.spaceId }));
  const next = (moved.length ? moved : s.spaces.filter((x) => x.kind !== "personal" && x.members.length > 1).flatMap((x) => {
    const w = sharedWindows(s, x, { from: evening, to: evening + LOOK_DAYS * DAY, minMs: HOUR }).find((y) => !inSleep(y));
    return w ? [{ ...slotIn(s, x.id, w), spaceId: x.id }] : [];
  })).sort((a, b) => a.start - b.start)[0];
  const on = s.events.filter((e) => !e.allDay && e.start <= now && e.end > now && e.rsvp?.[ME] !== "no").sort((a, b) => b.end - a.end)[0];

  return { tasks, to, plans, ...(sleep ? { sleep } : {}), ...(next ? { next } : {}), ...(on ? { running: { title: on.title, end: on.end } } : {}) };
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
  const tasks = s.tasks.filter((t) => c.tasks.includes(t.id) && !t.done && t.due && t.due !== c.to).map((t) => ({ id: t.id, from: t.due!, to: c.to, ...(t.assignee ? { who: t.assignee } : {}) }));
  if (tasks.length) actions.moveTasks(tasks.map((t) => ({ id: t.id, due: t.to })), { at: now });

  const rest = l.sleep && c.sleep ? actions.addAvailabilityMany(l.sleep.spaceIds.map((spaceId) => ({ spaceId, memberId: ME, start: l.sleep!.start, end: l.sleep!.end, status: "busy" as const }))) : [];
  // What lies in the hours just marked for sleep was named on the card, so it is no news on Today.
  if (rest.length) for (const x of l.sleep!.over) { const e = s.events.find((y) => y.id === x.id); if (e) noteClash(e); }
  const plans = l.plans.flatMap((p): LowDay["plans"] => {
    const to = goesTo(p, c.plans[p.id]), e = getState().events.find((x) => x.id === p.id);
    if (!e) return [];
    // Moved meanwhile: what was chosen here was about another time.
    if (!to || !isAt(e, p)) return [];
    const was = { start: e.start, end: e.end };
    if (!p.asks.length) { movePlan(e, { ...e, ...to }); return [{ id: p.id, was, to }]; }
    return [{ id: p.id, ask: offerTime(e, to, c.tells ? "low_battery" : undefined), was, to }];
  });
  return { day: today, at: now, tasks, plans, rest, ...(rest.length && l.sleep ? { sleep: { start: l.sleep.start, end: l.sleep.end } } : {}) };
}

/**
 * All of it back in one tap. What somebody has done, moved, taken on or deleted since stays as they left it. A plan that is
 * at the new time by now goes back to the old one, and the others are asked again: their yes was to the shorter evening.
 * Once the old time has begun nobody could answer that any more, so then it stays where we agreed it is; a plan nobody was
 * asked about goes back all the same. Says which plans are not where they were.
 */
export function putBack(d: LowDay, now: number): CalEvent[] {
  const s = getState();
  const tasks = d.tasks.filter((x) => s.tasks.some((t) => t.id === x.id && !t.done && t.due === x.to && t.assignee === x.who));
  if (tasks.length) actions.moveTasks(tasks.map((x) => ({ id: x.id, due: x.from })), { since: d.at });
  if (d.rest.length) actions.deleteAvailabilityMany(d.rest);
  for (const p of d.plans) if (p.ask) actions.unask(p.ask);
  return putPlansBack(d.plans, now);
}
/** Asked about, and nobody's yes has moved it so far: when I take everything back now, one may still be on its way. */
export const stillAsked = (d: LowDay): LowDay["plans"] => d.plans.filter((p) => p.ask && !getState().events.some((e) => e.id === p.id && isAt(e, p.to)));
/** That yes has come after all, and moved the plan: it goes back too. Unless we agreed on that very time anew since. */
export function takeLateYes(plans: LowDay["plans"], now: number, canJoin = cloudEnabled) {
  const s = getState(), anew = plans.filter((p) => s.events.some((e) => e.id === p.id && isAt(e, p.to) && isWanted(s, e, canJoin)));
  for (const p of anew) forgetBack(p.id);
  putPlansBack(plans.filter((p) => !anew.includes(p)), now);
}
function putPlansBack(plans: LowDay["plans"], now: number): CalEvent[] {
  for (const p of plans) {
    const e = getState().events.find((x) => x.id === p.id);
    if (!e || !isAt(e, p.to) || (p.ask && p.was.start <= now)) continue;
    movePlan(e, { ...e, ...p.was });
    if (!p.ask) continue;
    const isAsked = getState().asks.some((a) => a.by === ME && a.kind === "event" && a.items[0] === e.id && !a.start && now - a.at < ASK_DAYS * DAY);
    if (!isAsked) actions.ask({ spaceId: e.spaceId, kind: "event", items: [e.id] });
  }
  return plans.flatMap((p) => getState().events.filter((e) => e.id === p.id && !isAt(e, p.was)));
}

export type PlanWord = { is: "waiting" | "done" | "moved" | "gone" | "passed" } | { is: "yes" | "no" | "change"; by?: string };
/** How a plan I asked about stands now. Several decide: it needs all of them, so one no is one. */
export function planWord(s: State, p: LowDay["plans"][number], now: number): PlanWord {
  const e = s.events.find((x) => x.id === p.id);
  if (!e) return { is: "gone" };
  if (!p.ask) return { is: "done" };
  const q = s.asks.find((a) => a.id === p.ask), said = Object.entries(q?.answers ?? {}), who = (a: string) => said.filter(([, x]) => x === a).map(([id]) => id);
  if (isAt(e, p.to)) return { is: "yes", ...(who("yes").length === 1 ? { by: who("yes")[0] } : {}) };
  if (!isAt(e, p.was)) return { is: "moved" };
  for (const a of ["no", "change"] as const) if (who(a).length) return { is: a, by: who(a)[0] };
  // Its time has come, or I took the question back by moving the plan myself.
  return { is: q && p.to.start > now ? "waiting" : "passed" };
}
