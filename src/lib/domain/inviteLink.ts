/**
 * Invite links say which space, who invited (WCW-102) and who it is for (WCW-257:
 * it works for one person, so whoever opens it sees whose place it is). The names ride in
 * the URL fragment next to the token (`/app/join#t=TOKEN&n=Home&by=Emma&to=Jamie`), so,
 * like the token, they never reach a server or its logs; the join page reads
 * them on the device. They are only labels: joining still checks the token on
 * the server, and a missing or edited name changes nothing but the greeting.
 * No framework imports.
 */
import { notJoined, type PersonLike } from "./people";

const MAX = 40;
const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, MAX);

/** Adds the space name, the inviter's name and the invited one's to an invite link's fragment. */
export function withInviteNames(url: string, names: { space?: string | null; by?: string | null; to?: string | null }): string {
  const hash = url.indexOf("#");
  if (hash < 0) return url;
  const p = new URLSearchParams(url.slice(hash + 1));
  const space = clean(names.space);
  const by = clean(names.by);
  const to = clean(names.to);
  if (space) p.set("n", space);
  if (by) p.set("by", by);
  if (to) p.set("to", to);
  return `${url.slice(0, hash)}#${p.toString()}`;
}

export type InviteHash = { token: string | null; space: string; by: string; to: string };

/** Reads `#t=…&n=…&by=…&to=…`. Names are trimmed and capped; a missing one is "". */
export function readInviteHash(hash: string): InviteHash {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { token: p.get("t"), space: clean(p.get("n")), by: clean(p.get("by")), to: clean(p.get("to")) };
}

/**
 * The space of a link that was sent from here, when its sender opens it to see what it looks like. It works once, so
 * joining with it would leave nothing for the one it is for. The link says only names, so names are compared.
 */
export const ownInvite = <S extends { owner: string; members: readonly PersonLike[] }>(spaces: readonly S[], label: (sp: S) => string, link: { space: string; to: string }): S | undefined =>
  link.space && link.to ? spaces.find((sp) => sp.owner === "me" && clean(label(sp)) === link.space && notJoined(sp).some((m) => clean(m.name) === link.to)) : undefined;
