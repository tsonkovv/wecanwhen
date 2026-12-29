/**
 * Invite wording (WCW-102), in the active language (WCW-099). The names come
 * from the link's fragment (./domain/inviteLink.ts); one key per sentence, so
 * each language can order the words its own way.
 */
import { BRAND } from "./brand";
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

/** What the invitation itself says (WCW-257): the same card where it is sent and on the page it opens. */
export function invitationWords(o: { space?: string; by?: string; to?: string }): { from: string; title: string; to?: string; note: string } {
  const space = clean(o.space);
  const to = clean(o.to);
  return {
    from: clean(o.by) || BRAND.name,
    title: space ? tr("Join “{space}”", { space }) : tr("Join a shared space"),
    to: to ? tr("For {name}", { name: to }) : undefined,
    note: tr("WeCanWhen keeps free times, plans, lists and costs in one place."),
  };
}
