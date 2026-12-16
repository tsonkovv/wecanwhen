/**
 * Words for the "It's a plan" card (WCW-055), kept apart from the drawing so they
 * can be tested. People are named as the space names them; "you" is the person
 * sharing. Only what the plan already holds: title, when, who's in.
 */
import { tagged } from "./domain/channels";
import { tr, trc, trn } from "./i18n";

export interface PlanCardPerson { id: string; name: string }

/** "Mia, Sam and you are in." The sharer goes last, like people say it. */
export function whoLine(people: PlanCardPerson[], me: string): string {
  if (!people.length) return "";
  const others = people.filter((p) => p.id !== me).map((p) => p.name);
  const hasMe = people.some((p) => p.id === me);
  if (!others.length) return tr("Pencilled in. Who’s coming?");
  if (others.length > 4) return hasMe ? trn(others.length, "You and {n} other are in.", "You and {n} others are in.") : trn(others.length, "{n} person is in.", "{n} people are in.");
  const names = hasMe ? [...others, trc("person", "you")] : others;
  if (names.length === 1) return tr("{name} is in.", { name: names[0] });
  const list = tr("{a} and {b}", { a: names.slice(0, -1).join(", "), b: names[names.length - 1] });
  return tr("{names} are in.", { names: list });
}

/**
 * Who goes on the card: the people who said Going, or, before anyone has
 * answered, everyone in the space (a confirmed poll is a plan for the space).
 */
export function cardPeople(members: PlanCardPerson[], rsvp: Record<string, string> | undefined): PlanCardPerson[] {
  const going = members.filter((m) => rsvp?.[m.id] === "going");
  const anyAnswer = members.some((m) => rsvp?.[m.id]);
  return anyAnswer ? going : members;
}

/**
 * The text that goes with the picture into the chat. The link is tagged so a
 * friend who taps it is counted as arriving from a plan card (WCW-079).
 */
export function shareText(title: string, when: string): string {
  return tr("It’s a plan: {title}, {when}. {link}", { title, when, link: tagged("wecanwhen.app", "/", "plan") });
}
