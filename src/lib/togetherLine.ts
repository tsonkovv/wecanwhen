import { addDays, isoFromMs } from "./dates";

/**
 * The one sentence under Today's greeting that makes the app feel like it knows
 * your people: "You and Mia are both free tonight." Built only from a confirmed
 * shared window (everyone marked free), never from unknown time. Returns null
 * when there is nothing worth saying (no window in the next 7 days).
 */
export function togetherLine(others: string[], window: { start: number; end: number }, now = Date.now()): string | null {
  if (!others.length || window.end <= now) return null;
  const who =
    others.length === 1 ? `You and ${others[0]} are both`
    : others.length === 2 ? `You, ${others[0]} and ${others[1]} are all`
    : `All ${others.length + 1} of you are`;
  const when = whenText(window.start, now);
  return when ? `${who} free ${when}.` : null;
}

function whenText(start: number, now: number): string | null {
  if (start <= now) return "right now";
  const today = isoFromMs(now);
  const day = isoFromMs(start);
  const hour = new Date(start).getHours();
  if (day === today) return hour >= 17 ? "tonight" : hour >= 12 ? "this afternoon" : "later today";
  if (day === addDays(today, 1)) return hour >= 17 ? "tomorrow evening" : "tomorrow";
  for (let i = 2; i < 7; i++) {
    if (day === addDays(today, i)) {
      const name = new Date(start).toLocaleDateString(undefined, { weekday: "long" });
      return hour >= 17 ? `${name} evening` : `on ${name}`;
    }
  }
  return null;
}
