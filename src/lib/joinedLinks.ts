/**
 * Links this phone has joined with, and where they led (WCW-257). The link stays in the chat and is an easy way back,
 * but it works only once: tapped again, it opens the space instead of saying that it is used up. Never leaves the device.
 */
const KEY = "wcw-joined-links";
const KEEP = 10;

const read = (): [string, string][] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string") : [];
  } catch {
    return [];
  }
};

export function noteJoinedLink(token: string, spaceId: string) {
  try { localStorage.setItem(KEY, JSON.stringify([[token, spaceId], ...read().filter(([t]) => t !== token)].slice(0, KEEP))); } catch { /* then it says it is used up */ }
}
/** The space a link led to, if it was joined with here. */
export const joinedWith = (token: string): string | undefined => read().find(([t]) => t === token)?.[1];
/** With the account's data, when it leaves this phone. */
export function forgetJoinedLinks() {
  try { localStorage.removeItem(KEY); } catch { /* nothing kept */ }
}
