/**
 * Words for the poll result card (WCW-146), kept apart from the drawing so they
 * can be tested. People are named as the space names them; "you" is the person
 * sharing. With initials only, nobody's name leaves the phone.
 */
import { tagged } from "./domain/channels";
import { initialsOf, type PollResult } from "./domain/pollResult";
import { tr, trc, trn } from "./i18n";

export interface CardPerson { id: string; name: string }

/** "Unanimous · 5 of 5", "By one vote · 3 to 2", "Tie, settled · 2 to 2". */
export function verdictLine(r: PollResult): string {
  const [a, b] = r.score;
  switch (r.verdict) {
    case "unanimous": return tr("Unanimous · {a} of {b}", { a, b: r.voters });
    case "close": return tr("By one vote · {a} to {b}", { a, b });
    case "tie": return tr("Tie, settled · {a} to {b}", { a, b });
    case "picked": return tr("Decided without a vote");
    default: return trn(r.voters, "{a} of {n} vote", "{a} of {n} votes", { a });
  }
}

/** A name as it goes on the card: the name, or just its initials. */
export const shownName = (name: string, initialsOnly: boolean) => (initialsOnly ? initialsOf(name) : name);

/** "Sam, Mira and you picked it." The sharer goes last, like people say it. Big groups are counted. */
export function pickedLine(people: CardPerson[], me: string, initialsOnly = false): string {
  if (!people.length) return "";
  const others = people.filter((p) => p.id !== me).map((p) => shownName(p.name, initialsOnly));
  const hasMe = people.some((p) => p.id === me);
  if (!others.length) return tr("You picked it.");
  if (others.length > 3) return hasMe ? trn(others.length, "You and {n} other picked it.", "You and {n} others picked it.") : trn(others.length, "{n} person picked it.", "{n} people picked it.");
  const names = hasMe ? [...others, trc("person", "you")] : others;
  if (names.length === 1) return tr("{name} picked it.", { name: names[0] });
  return tr("{names} picked it.", { names: tr("{a} and {b}", { a: names.slice(0, -1).join(", "), b: names[names.length - 1] }) });
}

/**
 * The text that goes with the picture into the chat. The link is tagged so a
 * friend who taps it is counted as arriving from a card (WCW-079), like the Free Together card.
 */
export function pollShareText(question: string, winner: string): string {
  return tr("Decided: {question} {winner}. {link}", { question: question.trim(), winner, link: tagged("wecanwhen.app", "/", "card") });
}
