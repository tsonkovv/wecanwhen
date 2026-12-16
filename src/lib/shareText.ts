import { tr } from "./i18n";

/**
 * Texts people send through their own chat, in the app's language (WCW-099).
 * Plain strings for the share sheet; WeCanWhen never sends them itself.
 */

/**
 * The poll nudge. Names are joined naturally ("Mia, Sam and Alex"); with no
 * names it still reads well. `closes` is an already formatted day ("Thu 18
 * Dec") or undefined; `closedPast` says the date has gone by.
 */
export function nudgeText(question: string, names: string[], closes?: string, closedPast = false): string {
  const q = question.trim().replace(/\s+/g, " ");
  const who = names.length === 0 ? "" : names.length === 1 ? names[0] : tr("{a} and {b}", { a: names.slice(0, -1).join(", "), b: names[names.length - 1] });
  const ask = who ? tr("{who}, still need your vote on “{question}”.", { who, question: q }) : tr("Still need your vote on “{question}”.", { question: q });
  const when = closes ? (closedPast ? tr("Voting was meant to close {day}: last chance.", { day: closes }) : tr("Voting closes {day}.", { day: closes })) : "";
  return [ask, when, tr("Open WeCanWhen to vote.")].filter(Boolean).join(" ");
}

/**
 * The pay-back reminder a payer sends through their own chat. No payment links
 * here: how people pay is Emilov's area (payments), waiting on his call.
 */
export function payBackText(o: { space: string; amount: string; latest?: string }): string {
  return o.latest
    ? tr("{space}: your part comes to {amount} (latest: {latest}). Mark it paid in WeCanWhen once you've sent it.", o as Record<string, string>)
    : tr("{space}: your part comes to {amount}. Mark it paid in WeCanWhen once you've sent it.", o);
}
