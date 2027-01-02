/**
 * What the plan's card says (WCW-055, WCW-256), kept apart from the drawing so it can be tested. Only what the plan
 * already holds: title, when, and who said Going. A name nobody has joined as yet has said nothing, so it isn't on it.
 */
import { fmtDateLong, fmtTime, isoFromMs } from "./dates";
import { tagged } from "./domain/channels";
import { goingIds } from "./domain/whosIn";
import { tr } from "./i18n";
import { FORMER_MEMBER, isPlanOf, ME, spaceById, type CalEvent, type State } from "./store";

export interface PlanFaces {
  /** Who said Going; or before anybody answered, who picked its time in the poll it came from. */
  ids: string[];
  /** Somebody has answered the plan itself. */
  answered: boolean;
}

export function planFaces(s: State, ev: CalEvent): PlanFaces {
  const members = spaceById(s, ev.spaceId)?.members.map((m) => m.id) ?? [];
  const answered = members.some((id) => ev.rsvp?.[id]);
  if (answered) return { ids: goingIds(ev.rsvp, members), answered };
  const poll = s.polls.find((p) => isPlanOf(ev, p)), won = poll?.options.find((o) => o.id === poll.confirmedOptionId);
  // Moved since: that isn't the time they picked.
  return { ids: won && won.start === ev.start && won.end === ev.end ? won.votes : [], answered };
}

/** Whether the card asks "Are you coming?": it is still ahead, and somebody it is for hasn't said. */
export const planAsks = (s: State, ev: CalEvent, now: number): boolean =>
  ev.end > now && !!spaceById(s, ev.spaceId)?.members.some((m) => m.id !== ME && m.name !== FORMER_MEMBER && !ev.rsvp?.[m.id]);

/** "Saturday 19 December, 19:00", for the line in the chat. */
export function planWhen(ev: CalEvent): string {
  const day = fmtDateLong(isoFromMs(ev.start));
  return ev.allDay ? day : `${day}, ${fmtTime(ev.start)}`;
}

/**
 * The text that goes with the picture into the chat. The link is tagged so a
 * friend who taps it is counted as arriving from a plan card (WCW-079).
 */
export function shareText(title: string, when: string, asks: boolean): string {
  const link = tagged("wecanwhen.app", "/", "plan");
  return asks ? tr("{title}, {when}. Are you coming? {link}", { title, when, link }) : tr("It’s a plan: {title}, {when}. {link}", { title, when, link });
}
