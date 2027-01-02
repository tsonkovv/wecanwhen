/** What the picture of a week says (WCW-262), kept apart from the drawing so it can be tested. */
import { fmtRange, fmtWeekdayShort, parseISODate } from "./dates";
import { tagged } from "./domain/channels";
import { capital, formatLocale, list, msg, tr } from "./i18n";
import type { ShiftWord, WeekPicture } from "./weekPicture";

const SHIFTS: Record<ShiftWord, [one: string, more: string]> = {
  early: [msg("Early shift"), msg("Early shifts")], day: [msg("Day shift"), msg("Day shifts")], late: [msg("Late shift"), msg("Late shifts")],
  night: [msg("Night shift"), msg("Night shifts")], long: [msg("24-hour shift"), msg("24-hour shifts")],
};
/** Under so many strokes: the word alone, without the number. */
export const shiftWord = (kind: ShiftWord, count: number) => tr(SHIFTS[kind][count === 1 ? 0 : 1]);

/**
 * The line that is read first: the days we are free together; where none is left, those we have a plan on. A week with neither
 * says nothing about it: a picture is no place to tell a couple, or their friends, that they have no time.
 */
export function bigLine(p: WeekPicture): { label: string; days: number[]; isFree: boolean } | null {
  if (p.freeDays.length) return { label: p.shifts.length ? tr("Still free together") : tr("Free together"), days: p.freeDays, isFree: true };
  const days = p.days.map((_, col) => col).filter((col) => col >= p.over && p.plans.some((x) => !x.isOver && x.col <= col && col <= x.last));
  return days.length ? { label: tr("Plans together"), days, isFree: false } : null;
}

const weekdayLong = (iso: string) => new Intl.DateTimeFormat(formatLocale(), { weekday: "long" }).format(parseISODate(iso));

const listed = (p: Pick<WeekPicture, "days">, cols: number[], length: "short" | "long"): string =>
  cols.length === 7 ? tr("Every day") : list(cols.map((c) => (length === "long" ? weekdayLong : fmtWeekdayShort)(p.days[c])));
/** "Wed, Sat and Sun", the way the language lists them. The last two stay on one line: "and" at the end of one looks torn off. */
export const namesOf = (p: Pick<WeekPicture, "days">, cols: number[], length: "short" | "long"): string =>
  capital(listed(p, cols, length)).replace(/ (?=\S+$)/, cols.length === 7 ? " " : "\u00a0");

export const weekRange = (p: Pick<WeekPicture, "days">) => fmtRange(p.days[0], p.days[6]);
export const weekFileName = (p: Pick<WeekPicture, "days">) => tr("Our week, {dates}", { dates: weekRange(p) });

/** The link that works: copied, and beside the picture in the chat. */
export const WEEK_LINK = tagged("https://wecanwhen.app", "/", "card");
export const weekShareText = () => tr("Our week. When are you all free? {link}", { link: tagged("wecanwhen.app", "/", "card") });

/** Which of the picked plans are written on it where only so many fit: those still ahead first, in their own order. */
export function titlesOn<P extends { id: string; isOver: boolean }>(plans: P[], written: string[], room: number): P[] {
  const picked = plans.filter((x) => written.includes(x.id)), first = [...picked.filter((x) => !x.isOver), ...picked.filter((x) => x.isOver)].slice(0, room);
  return picked.filter((x) => first.includes(x));
}

/** `written`: the plans whose titles are on it. */
export function weekAlt(p: WeekPicture, written: string[]): string {
  const big = bigLine(p);
  return [
    weekFileName(p),
    ...p.shifts.map((x) => `${shiftWord(x.kind, x.count)}: ${x.count}`),
    ...(big ? [`${big.label}: ${listed(p, big.days, "long")}`] : []),
    ...p.plans.filter((x) => written.includes(x.id)).map((x) => `${capital(weekdayLong(p.days[x.col]))}: ${x.title}`),
  ].map((x) => (x.endsWith(".") ? x : `${x}.`)).join(" "); // a date can end in a full stop of its own
}
