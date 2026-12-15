/**
 * Words for the "It's a plan" card (WCW-055), kept apart from the drawing so they
 * can be tested. People are named as the space names them; "you" is the person
 * sharing. Only what the plan already holds: title, when, who's in.
 */
import { tagged } from "./domain/channels";

export interface PlanCardPerson { id: string; name: string }

/** "Mia, Sam and you are in." The sharer goes last, like people say it. */
export function whoLine(people: PlanCardPerson[], me: string): string {
  if (!people.length) return "";
  const others = people.filter((p) => p.id !== me).map((p) => p.name);
  const hasMe = people.some((p) => p.id === me);
  if (!others.length) return "Pencilled in. Who’s coming?";
  if (others.length > 4) return hasMe ? `You and ${others.length} others are in.` : `${others.length} people are in.`;
  const names = hasMe ? [...others, "you"] : others;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${list} ${names.length === 1 ? "is" : "are"} in.`;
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
  return `It’s a plan: ${title}, ${when}. ${tagged("wecanwhen.app", "/", "plan")}`;
}
