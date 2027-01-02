/**
 * Long-term reminders (WCW-224): car insurance, a yearly check-up, a passport. Things that
 * come round once in months or years and are easy to forget. No framework imports.
 *
 * A reminder is an ordinary to-do that carries `remind`: how many days before its date it
 * comes up. Until then it rests: it is on its own page and nowhere else, so a list of what
 * to do today never holds something due next autumn. From that day on it is up, until done.
 * Done moves it to its next date (./repeat.ts); without a repeat it is over.
 */
import { isRepeat, nextDue, occurrence, type Repeat } from "./repeat";

export const ABOUT = ["car", "health", "home", "papers", "money", "pets", "people"] as const;
/** What it is about: only for its picture and colour, never sent in an alert. */
export type About = (typeof ABOUT)[number];

export interface Remind {
  /** Comes up this many days before its date. 0 = on the day. */
  days: number;
  about?: About;
  /** When it was last done, "YYYY-MM-DD". */
  last?: string;
  /** Put off: quiet again until this day. */
  later?: string;
}
/** The part of a to-do these rules read. `remind` and `repeat` may be damaged or from a newer app. */
export interface Reminding { id: string; title: string; done: boolean; due?: string; repeat?: Repeat; remind?: unknown }

export const MAX_LEAD = 366;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === "string" && ISO.test(v);

/** Its reminder, cleaned; undefined = an ordinary to-do (also when the data is damaged, so nothing gets lost). */
export function remindOf(t: { remind?: unknown }): Remind | undefined {
  const r = t.remind as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object" || Array.isArray(r)) return undefined;
  if (!Number.isInteger(r.days) || (r.days as number) < 0 || (r.days as number) > MAX_LEAD) return undefined;
  return {
    days: r.days as number,
    ...(ABOUT.includes(r.about as About) ? { about: r.about as About } : {}),
    ...(isDay(r.last) ? { last: r.last } : {}),
    ...(isDay(r.later) ? { later: r.later } : {}),
  };
}

export const plusDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Whole days from one date to another. */
export const daysTo = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The day it comes up: its days before the date, or the day it was put off to, never past the date itself. */
export function comesUp(t: Reminding): string | undefined {
  const r = remindOf(t);
  if (!r || !t.due) return undefined;
  const up = plusDays(t.due, -r.days);
  return r.later && r.later > up ? (r.later < t.due ? r.later : t.due) : up;
}

export type Stage = "rest" | "up" | "late" | "done";
export function stageOf(t: Reminding, today: string): Stage {
  if (t.done) return "done";
  const up = comesUp(t);
  if (!t.due || !up || today >= up) return t.due && today > t.due ? "late" : "up";
  return "rest";
}
/** Held back from every list but its own page. */
export const resting = (t: Reminding, today: string): boolean => !!remindOf(t) && stageOf(t, today) === "rest";

/**
 * Is a reminder that is over (a renewed passport) opened again by this change? A new date or a
 * rhythm asks for the next one. Another name or person doesn't.
 */
export const reopens = (was: Reminding, now: { due: string; repeat?: unknown }): boolean => was.done && (now.due !== was.due || (!!now.repeat && !was.repeat));

/** A week's peace, while more than a week is left. */
export function snoozeTo(t: Reminding, today: string): string | null {
  const later = plusDays(today, 7);
  return stageOf(t, today) === "up" && !!t.due && later < t.due ? later : null;
}

/** Every how many months it comes round; 0 = once. */
export const monthsOf = (r: Repeat | undefined): number => (isRepeat(r) && r.every === "month" ? r.interval : 0);

/** The first date to wait for, when all you know is when it was last done. */
export function firstDue(last: string, months: number, fromDone: boolean, today: string): string {
  const r: Repeat = { every: "month", interval: months, start: last };
  if (fromDone) { const next = occurrence(r, 1); return next < today ? today : next; }
  let k = 1;
  while (occurrence(r, k) < today) k++;
  return occurrence(r, k);
}

/** Its date and the ones after it, up to `until`. What counts from the day it's done is counted from its date here. */
export function nextDates(t: Reminding, until: string): string[] {
  const out: string[] = [];
  const r = isRepeat(t.repeat) ? t.repeat : undefined;
  for (let d = t.due; d && d <= until && out.length < 60; d = r && nextDue(r, d, d)) out.push(d);
  return out;
}

const monthOf = (iso: string) => iso.slice(0, 7);
const addMonth = (month: string, n: number) => {
  const total = +month.slice(0, 4) * 12 + (+month.slice(5, 7) - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
};

/** Twelve months from this one, each with what falls in it. Late ones wait in this month. */
export function yearAhead<T extends Reminding>(list: T[], today: string): { month: string; on: { id: string; date: string; t: T }[] }[] {
  const now = monthOf(today);
  const months = Array.from({ length: 12 }, (_, i) => ({ month: addMonth(now, i), on: [] as { id: string; date: string; t: T }[] }));
  const until = `${months[11].month}-31`;
  for (const t of list) {
    if (t.done || !remindOf(t)) continue;
    for (const date of nextDates(t, until)) {
      const m = date < today ? months[0] : months.find((x) => x.month === monthOf(date));
      m?.on.push({ id: t.id, date, t });
      if (date < today) break; // late: it is about now, not about the years behind it
    }
  }
  for (const m of months) m.on.sort((a, b) => a.date.localeCompare(b.date));
  return months;
}

const byDue = (a: Reminding, b: Reminding) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title);

/** The page's list: what is up now, what comes later (soonest first), what is over (latest first). */
export function groupReminders<T extends Reminding>(list: T[], today: string): { up: T[]; later: T[]; done: T[] } {
  const mine = list.filter((t) => remindOf(t)).sort(byDue);
  const at = (...stages: Stage[]) => mine.filter((t) => stages.includes(stageOf(t, today)));
  return { up: at("up", "late"), later: at("rest"), done: at("done").reverse() };
}

const LEADS = [0, 3, 7, 14, 30, 60, 90, 180];
/** How early to say it when nobody chose: enough to act, not so early that it nags. */
export const leadFor = (months: number): number => (months === 0 || months >= 12 ? 30 : months >= 6 ? 14 : months >= 3 ? 7 : 3);
/** The choices, each at most half the wait between two times; `has` = what it is set to now. */
export const leadChoices = (months: number, has?: number): number[] =>
  [...new Set([...LEADS.filter((d) => !months || d <= months * 15), ...(has === undefined ? [] : [has])])].sort((a, b) => a - b);

/**
 * What a typed line is about, in the five languages of the app. "word" is the whole word,
 * "stem*" any ending of it. The order matters: a vet is about a pet before it is a doctor, and
 * car insurance about the car before it is money. "Check-up" alone is the doctor's, but only
 * when nothing else says what is checked: a chimney has one too.
 */
const WORDS: [About, string][] = [
  ["pets", "vet vets pet pets dog dogs cat cats puppy kitten flea* tick ticks veterin* pes psa psí psy kočk* zvíř* klíšť* weteryn* pies kot kota koty zwierz* kleszcz* ветеринар* пес песа собак* кіт кота кішк* куче* котка котк* кліщ* кърлеж* улюбл* любимец* любимц* mazlíč*"],
  ["car", "car cars vehicle mot tyre tyres tire tires vignette toll auto auta autem autě vůz vozu stk pneu* dálniční* technick* samoch* opon* winiet* techniczn* авто автомобіл* автомобил* машин* шин* техогляд* технічн* технически* осцпв віньєтк* кола колата гуми гумите винетк*"],
  ["people", "birthday* anniversar* narozenin* výročí svátek* urodzin* rocznic* imienin* народження річниц* іменин* рожден* годишнин* именден*"],
  ["papers", "passport* visa residence permit id licence license pas pasu občan* průkaz* řidič* vízum víza pobyt* paszport* dowód dowodu prawo wiza wizy паспорт* віза візу посвідк* посвідчен* дозвіл водійськ* книжка шофьорск* виза разрешени* лична"],
  ["health", "doctor* dentist* gp eye eyes glasses lens lenses vaccin* flu jab shot blood skin mammogram* gynaec* gynec* hygienist zubař* zuby zubní lékař* doktor* oči oční očkov* krev krve kožní dentyst* lekarz* badani* okulist* szczepi* krwi стоматолог* лікар* зуб зуби зубн* окуліст* щеплен* аналіз* зъболекар* лекар* ваксин* очен очи кръв кръвн*"],
  ["home", "boiler* chimney* smoke filter* gutter* heating home house flat rent lease kotel kotle kotlů komín* hlásič* filtr* domác* domov* dům domu byt bytu nájem* piec pieca kocioł kotła komin* czujnik* dom mieszkan* котел котла димар* димох* датчик* фільтр* дім будин* житл* квартир* оренд* комин* филтър филтр* жилищ* дом дома домът наем*"],
  ["money", "tax taxes insurance contract* subscription* trial warranty mortgage loan bank bill bills fee daň daně daňov* pojišt* pojist* smlouv* předplat* záruk* hypoték* poplat* podatk* podatek ubezpiecz* umow* subskryp* gwaranc* kredyt* opłat* подат* страхув* страховк* договір договор* підписк* гаранті* кредит* данък* данъч* застрахов* абонамент* гаранци* такс*"],
  ["health", "checkup check-up prohlíd* огляд преглед*"],
];
const TESTS = WORDS.map(([about, words]) => {
  const all = words.split(" ");
  return { about, whole: new Set(all.filter((w) => !w.endsWith("*"))), stems: all.filter((w) => w.endsWith("*")).map((w) => w.slice(0, -1)) };
});
export function guessAbout(line: string): About | undefined {
  const words = line.normalize("NFC").toLowerCase().replace(/[’']s\b/g, "").split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  return TESTS.find(({ whole, stems }) => words.some((w) => whole.has(w) || stems.some((x) => w.startsWith(x))))?.about;
}

/** A topic that came with the line, from an idea or a saved reminder, and what the words alone said then. */
export interface GivenTopic { about: About; guess: About | undefined }
export const givenTopic = (title: string, about: About | undefined): GivenTopic | undefined => (about ? { about, guess: guessAbout(title) } : undefined);
/** The topic of the line as it reads now: the given one, until the words say something else than they did. */
export function topicOf(line: string, given: GivenTopic | undefined): About | undefined {
  const guess = guessAbout(line);
  return given && (!guess || guess === given.guess) ? given.about : guess;
}
