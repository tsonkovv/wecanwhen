/** What the picture of a week says (WCW-262), kept apart from the drawing so it can be tested. */
import { fmtRange, fmtWeekdayShort, parseISODate } from "./dates";
import { tagged } from "./domain/channels";
import { capital, formatLocale, list, msg, tr } from "./i18n";
import type { ShiftWord, WeekPicture } from "./weekPicture";

const SHIFTS: Record<ShiftWord, string> = {
  early: msg("Early shifts"), day: msg("Day shifts"), late: msg("Late shifts"), night: msg("Night shifts"), long: msg("24-hour shifts"),
};
export const shiftWord = (kind: ShiftWord) => tr(SHIFTS[kind]);

/**
 * The line that is read first: the days we are free together; where none is left, those we have a plan on. A week with neither
 * says nothing about it: a picture is no place to tell a couple, or their friends, that they have no time.
 */
export function bigLine(p: WeekPicture): { label: string; days: number[] } | null {
  if (p.freeDays.length) return { label: p.shifts.length ? tr("Still free together") : tr("Free together"), days: p.freeDays };
  const days = [...new Set(p.plans.map((x) => x.col))].filter((col) => col >= p.over);
  return days.length ? { label: tr("Plans together"), days } : null;
}

const weekdayLong = (iso: string) => new Intl.DateTimeFormat(formatLocale(), { weekday: "long" }).format(parseISODate(iso));

/** "Wed, Sat and Sun", the way the language lists them. */
export const namesOf = (p: Pick<WeekPicture, "days">, cols: number[], length: "short" | "long"): string =>
  cols.length === 7 ? tr("Every day") : capital(list(cols.map((c) => (length === "long" ? weekdayLong : fmtWeekdayShort)(p.days[c]))));

export const weekRange = (p: Pick<WeekPicture, "days">) => fmtRange(p.days[0], p.days[6]);
export const weekFileName = (p: Pick<WeekPicture, "days">) => tr("Our week, {dates}", { dates: weekRange(p) });

/** The link that works: copied, and beside the picture in the chat. */
export const WEEK_LINK = tagged("https://wecanwhen.app", "/", "card");
export const weekShareText = () => tr("Our week. When are you all free? {link}", { link: tagged("wecanwhen.app", "/", "card") });

/** `written`: the plans whose titles are on it. */
export function weekAlt(p: WeekPicture, written: string[]): string {
  const big = bigLine(p);
  return [
    weekFileName(p),
    ...p.shifts.map((x) => `${shiftWord(x.kind)}: ${x.count}`),
    ...(big ? [`${big.label}: ${namesOf(p, big.days, "long")}`] : []),
    ...p.plans.filter((x) => written.includes(x.id)).map((x) => `${capital(weekdayLong(p.days[x.col]))}: ${x.title}`),
  ].map((x) => `${x}.`).join(" ");
}
