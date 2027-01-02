/**
 * "More options" on the card (Drop it in, WCW-259): the form saves, and the others are asked about it as the card would
 * have. Nobody is asked in a personal space, about something only I can see, or where nobody else can answer yet.
 */
import { cloudEnabled } from "./cloud/client";
import { canAnswer } from "./domain/people";
import type { DropKind } from "./domain/drop";
import { actions, getState, ME, spaceById, type State } from "./store";

const listOf = (s: State, kind: DropKind): readonly { id: string; spaceId: string; private?: boolean }[] =>
  kind === "event" ? s.events : kind === "task" ? s.tasks : kind === "shopping" ? s.shopping : kind === "poll" ? s.polls : s.expenses;

/** Asks about what was just added. Gives its Undo, or undefined when there is nobody to ask. */
export function askAboutNew(kind: DropKind, ids: readonly string[], canJoin = cloudEnabled): (() => void) | undefined {
  const s = getState(), items = listOf(s, kind).filter((x) => ids.includes(x.id) && !x.private), space = spaceById(s, items[0]?.spaceId ?? "");
  if (!space || space.kind === "personal" || !space.members.some((m) => m.id !== ME && canAnswer(space, m.id, canJoin))) return undefined;
  const id = actions.ask({ spaceId: space.id, kind, items: items.map((x) => x.id) });
  // Who asks is coming.
  if (kind === "event" && !s.events.find((e) => e.id === items[0].id)?.rsvp?.[ME]) actions.answerEvent(items[0].id, "going");
  return () => actions.unask(id);
}
