/**
 * Invite wording (WCW-102), in the active language (WCW-099). The names come
 * from the link's fragment (./domain/inviteLink.ts); one key per sentence, so
 * each language can order the words its own way.
 */
import { tr } from "./i18n";

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

/** The message that goes with the link in the share sheet or a pasted chat. */
export function inviteMessage(o: { who?: string; space?: string; by?: string }): string {
  const who = clean(o.who);
  const space = clean(o.space);
  const by = clean(o.by);
  if (by && space) return who ? tr("{who}, {by} invited you to “{space}” on WeCanWhen.", { who, by, space }) : tr("{by} invited you to “{space}” on WeCanWhen.", { by, space });
  if (by) return who ? tr("{who}, {by} invited you to our shared space on WeCanWhen.", { who, by }) : tr("{by} invited you to our shared space on WeCanWhen.", { by });
  if (space) return who ? tr("{who}, join “{space}” on WeCanWhen.", { who, space }) : tr("Join “{space}” on WeCanWhen.", { space });
  return who ? tr("{who}, join our shared space on WeCanWhen.", { who }) : tr("Join our shared space on WeCanWhen.");
}

/** The join page's heading and line, from the names in the link. */
export function joinGreeting(h: { space: string; by: string }): { title: string; subtitle: string } {
  return {
    title: h.space ? tr("Join “{space}”", { space: h.space }) : tr("Join a shared space"),
    subtitle: h.by ? tr("{by} invited you to plan together on WeCanWhen.", { by: h.by }) : tr("Someone invited you to plan together on WeCanWhen."),
  };
}
