/**
 * Whose invite went out from this phone, and when (WCW-257): the list of people says "Invite sent" while the link
 * still works. Ids and times only, never the link. No framework imports.
 */
export const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
export type InvitesSent = Readonly<Record<string, number>>;

/** Reads what was kept; anything that isn't a time, or whose link has run out by now, is left out. */
export function readInvitesSent(raw: string | null, now: number): InvitesSent {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter(([, at]) => typeof at === "number" && at <= now && now - at < INVITE_MS));
  } catch {
    return {};
  }
}
