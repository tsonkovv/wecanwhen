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
