import { addDays, isoFromMs } from "./dates";
import { msg, tr, trn } from "./i18n";

/**
 * The one sentence under Today's greeting that makes the app feel like it knows
 * your people: "You and Mia are both free tonight." Built only from a confirmed
 * shared window (everyone marked free), never from unknown time. Returns null
 * when there is nothing worth saying (no window in the next 7 days).
 *
 * Each "when" is a whole phrase of its own (WCW-099): weekdays take different
 * prepositions and cases in Czech, Polish and Ukrainian, so none is pieced together.
 */
export function togetherLine(others: string[], window: { start: number; end: number }, now = Date.now()): string | null {
  if (!others.length || window.end <= now) return null;
  const when = whenText(window.start, now);
  if (!when) return null;
  return others.length === 1 ? tr("You and {name} are both free {when}.", { name: others[0], when })
    : others.length === 2 ? tr("You, {a} and {b} are all free {when}.", { a: others[0], b: others[1], when })
    : trn(others.length + 1, "All {n} of you are free {when}.", "All {n} of you are free {when}.", { when });
}

// Sunday first, as Date.getDay() counts.
const ON_DAY = [msg("on Sunday"), msg("on Monday"), msg("on Tuesday"), msg("on Wednesday"), msg("on Thursday"), msg("on Friday"), msg("on Saturday")];
const DAY_EVENING = [msg("Sunday evening"), msg("Monday evening"), msg("Tuesday evening"), msg("Wednesday evening"), msg("Thursday evening"), msg("Friday evening"), msg("Saturday evening")];

function whenText(start: number, now: number): string | null {
  if (start <= now) return tr("right now");
  const today = isoFromMs(now);
  const day = isoFromMs(start);
  const hour = new Date(start).getHours();
  if (day === today) return hour >= 17 ? tr("tonight") : hour >= 12 ? tr("this afternoon") : tr("later today");
  if (day === addDays(today, 1)) return hour >= 17 ? tr("tomorrow evening") : tr("tomorrow");
  for (let i = 2; i < 7; i++) {
    if (day === addDays(today, i)) {
      const wd = new Date(start).getDay();
      return tr(hour >= 17 ? DAY_EVENING[wd] : ON_DAY[wd]);
    }
  }
  return null;
}
