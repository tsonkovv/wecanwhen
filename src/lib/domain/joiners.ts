/**
 * Who joined a shared space since this device last looked (brain T-056 step 3):
 * the inviter gets a moment when someone accepts. Pure: the caller keeps `seen`
 * (ids of the members with an account, per space) on the device. A space seen for the
 * first time is only recorded, so joining someone else's space never announces the people
 * already in it. A name typed for somebody isn't kept: it would hide them the day they
 * take that place over from their own phone (WCW-242).
 */
export type SeenMembers = Record<string, string[]>;
type SpaceLike = { id: string; name: string; kind: string; members: { id: string; name: string; account?: boolean }[] };
export type Joined = { spaceId: string; space: string; names: string[] };

/** New members with an account in shared spaces, and the seen map to store next. With no seen map yet, nothing is new. */
export function newJoiners(spaces: SpaceLike[], seen: SeenMembers | null, me: string[]): { joined: Joined[]; next: SeenMembers } {
  const next: SeenMembers = {};
  const joined: Joined[] = [];
  for (const sp of spaces) {
    if (sp.kind === "personal") continue;
    next[sp.id] = sp.members.filter((m) => m.account).map((m) => m.id);
    const before = seen?.[sp.id];
    if (!before) continue;
    const names = sp.members.filter((m) => m.account && !before.includes(m.id) && !me.includes(m.id)).map((m) => m.name.trim()).filter(Boolean);
    if (names.length) joined.push({ spaceId: sp.id, space: sp.name, names });
  }
  return { joined, next };
}

/** Reads the stored map; anything malformed counts as "not looked yet". */
export function parseSeenMembers(raw: string | null): SeenMembers | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    const out: SeenMembers = {};
    for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === "string");
    return out;
  } catch {
    return null;
  }
}
