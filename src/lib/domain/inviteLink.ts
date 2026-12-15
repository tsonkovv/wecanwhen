/**
 * Invite links say which space and who invited (WCW-102). The names ride in
 * the URL fragment next to the token (`/app/join#t=TOKEN&n=Home&by=Emma`), so,
 * like the token, they never reach a server or its logs; the join page reads
 * them on the device. They are only labels: joining still checks the token on
 * the server, and a missing or edited name changes nothing but the greeting.
 * No framework imports.
 */

const MAX = 40;
const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX);

/** Adds the space name and the inviter's first name to an invite link's fragment. */
export function withInviteNames(url: string, names: { space?: string | null; by?: string | null }): string {
  const hash = url.indexOf("#");
  if (hash < 0) return url;
  const p = new URLSearchParams(url.slice(hash + 1));
  const space = clean(names.space);
  const by = clean(names.by);
  if (space) p.set("n", space);
  if (by) p.set("by", by);
  return `${url.slice(0, hash)}#${p.toString()}`;
}

export type InviteHash = { token: string | null; space: string; by: string };

/** Reads `#t=…&n=…&by=…`. Names are trimmed and capped; a missing one is "". */
export function readInviteHash(hash: string): InviteHash {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { token: p.get("t"), space: clean(p.get("n")), by: clean(p.get("by")) };
}

/** The message that goes with the link in the share sheet or a pasted chat. */
export function inviteMessage(o: { who?: string; space?: string; by?: string }): string {
  const who = clean(o.who);
  const space = clean(o.space);
  const by = clean(o.by);
  const where = space ? `“${space}”` : "our shared space";
  const lead = by ? `${by} invited you to ${where} on WeCanWhen` : `Join ${where} on WeCanWhen`;
  return `${who ? `${who}, ` : ""}${who && !by ? lead.charAt(0).toLowerCase() + lead.slice(1) : lead}.`;
}

/** The join page's heading and line, from the names in the link. */
export function joinGreeting(h: Pick<InviteHash, "space" | "by">): { title: string; subtitle: string } {
  const title = h.space ? `Join “${h.space}”` : "Join a shared space";
  const subtitle = h.by
    ? `${h.by} invited you to plan together on WeCanWhen.`
    : "Someone invited you to plan together on WeCanWhen.";
  return { title, subtitle };
}
