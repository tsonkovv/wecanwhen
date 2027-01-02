/**
 * First run (WCW-043): someone pastes a link a friend sent them. Only our own
 * links are opened, and always on the current site (no open redirect):
 *   /t#CODE, /cs/t#CODE, /t/result#CODE  Free Together: answer as a guest, no account
 *   /app/join#t=TOKEN, /app/join/cs#t=TOKEN  invite to a shared space (joining asks for an email); the names it
 *   carries come along, so the page still says who it is from, for which space and for whom (WCW-275)
 * Returns the path to open, or null when the text is not one of those links.
 */
import { readInviteHash, withInviteNames } from "./domain/inviteLink";
import { isTogetherPath } from "./domain/togetherPath";

const HOSTS = new Set(["wecanwhen.app", "www.wecanwhen.app"]);

export function friendLinkTarget(raw: string, origin: string): string | null {
  // A pasted message may hold words around the link: try each word.
  for (const word of raw.split(/\s+/)) {
    const to = word && targetOf(word, origin);
    if (to) return to;
  }
  return null;
}

function targetOf(text: string, origin: string): string | null {
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!HOSTS.has(u.hostname) && u.origin !== origin) return null;
  // Links carry the sender's language (/cs/t, WCW-211; /app/join/cs, WCW-257); the page itself follows the reader's.
  const path = u.pathname.replace(/\/+$/, "").replace(/^(\/app\/join)\/(cs|pl|uk|bg)$/, "$1") || "/";
  const hash = u.hash.slice(1);
  if (isTogetherPath(path) && hash) return `/t#${hash}`;
  if (path === "/app/join") {
    const { token, ...names } = readInviteHash(hash);
    if (token) return withInviteNames(`/app/join#t=${encodeURIComponent(token)}`, names);
  }
  return null;
}
