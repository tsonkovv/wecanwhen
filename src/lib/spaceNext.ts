import { addDays, dayBounds, fmtDayShort, fmtTime, isoFromMs } from "./dates";
import { votesText, votesWaiting } from "./dayLine";
import { tr } from "./i18n";
import type { State } from "./store";

/**
 * What comes next in a space, for its row in the Spaces list (WCW-226): the rows only said
 * how many people and open items a space has, so you opened each one to see if anything is on.
 * The next plan; a vote people wait for goes before a plan that is more than a week away.
 * Signed in, a space the account doesn't have says that first: there was no room for it (WCW-237),
 * or it still waits to go up. Nobody else can see it yet.
 */
export function spaceNext(s: State, spaceId: string, today: string, now = Date.now()): string | null {
  if (s.cloud && !s.cloud.me[spaceId]) return tr("Only on this device");
  const plan = s.events.filter((e) => e.spaceId === spaceId && e.end > now).sort((a, b) => a.start - b.start)[0];
  const votes = votesWaiting(s.polls.filter((p) => p.spaceId === spaceId), today);
  if (votes && !(plan && plan.start < dayBounds(addDays(today, 7)).rangeStart)) return votesText(votes);
  if (!plan) return null;
  const day = isoFromMs(plan.start);
  const when = day <= today ? tr("Today") : day === addDays(today, 1) ? tr("Tomorrow") : fmtDayShort(plan.start);
  return `${plan.allDay || day < today ? when : `${when}, ${fmtTime(plan.start)}`} · ${plan.title}`;
}
