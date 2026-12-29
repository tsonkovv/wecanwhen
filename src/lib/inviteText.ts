/**
 * Invite wording (WCW-102), in the active language (WCW-099). The names come
 * from the link's fragment (./domain/inviteLink.ts); one key per sentence, so
 * each language can order the words its own way.
 */
import { tr } from "./i18n";

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

/** The message that goes with the link in the share sheet. It goes out under the sender's own name, so it says "I" (WCW-257). */
export function inviteMessage(o: { who?: string; space: string }): string {
  const who = clean(o.who), space = clean(o.space);
  return who ? tr("{who}, I’m inviting you to our space “{space}” on WeCanWhen.", { who, space }) : tr("I’m inviting you to our space “{space}” on WeCanWhen.", { space });
}

/** What the invitation itself says (WCW-257): the same card where it is sent and on the page it opens. */
export function invitationWords(o: { space?: string; by?: string; to?: string }): { from?: string; title: string; to?: string; note: string } {
  const space = clean(o.space);
  const to = clean(o.to);
  return {
    from: clean(o.by) || undefined,
    title: space ? tr("Join “{space}”", { space }) : tr("Join a shared space"),
    to: to ? tr("For {name}", { name: to }) : undefined,
    note: tr("WeCanWhen is a shared planner: free time, plans, lists and costs in one place."),
  };
}
