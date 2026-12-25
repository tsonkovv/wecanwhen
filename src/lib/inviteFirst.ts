/**
 * Invite first (WCW-084, stranger review 2026-12-15): a shared space you made
 * and nobody else is in yet can't find time, count votes or split a bill.
 * Today asks for the people before anything else, and holds back the Pro ask
 * for that space until there is someone to share Pro with.
 * Pure: no React, no storage.
 */
type SpaceLike = { id: string; name: string; kind: string; owner: string; members: readonly { id: string; name?: string; /** has joined with an account */ account?: boolean }[]; createdAt: number };

/**
 * The shared space Today should ask you to fill, or null. Follows the space filter when one is picked.
 * Spaces in `hidden` were closed with the card's X (WCW-090) and are skipped.
 * With `canJoin` (a build with accounts) a name you typed for somebody isn't enough: they are in once
 * they have joined from their own phone (WCW-242). Without accounts, names are all a planner can have.
 * When both of you kept the same week, each has a space with the other's name in it. Whoever joined the
 * other's space is together with them already, so their own copy asks for nobody.
 */
export function spaceToFill<S extends SpaceLike>(
  spaces: readonly S[],
  me: string,
  activeId: string | null,
  hidden: readonly string[] = [],
  canJoin = false,
): S | null {
  const others = (x: S) => x.members.filter((m) => m.id !== me && (!canJoin || m.account)).length;
  const key = (name = "") => name.trim().toLowerCase();
  const withMe = new Set(canJoin ? spaces.filter((x) => x.kind !== "personal" && x.owner !== me).flatMap((x) => x.members.filter((m) => m.id !== me && m.account).map((m) => key(m.name))) : []);
  const leftOver = (x: S) => x.members.length > 1 && x.members.every((m) => m.id === me || withMe.has(key(m.name)));
  const lone = spaces
    .filter((x) => x.kind !== "personal" && x.owner === me && !others(x) && !leftOver(x) && !hidden.includes(x.id))
    .sort((a, b) => a.createdAt - b.createdAt);
  if (activeId) return lone.find((x) => x.id === activeId) ?? null;
  return lone[0] ?? null;
}

/** True when a space has someone besides you, so a Pro ask for it makes sense. */
export const hasCompany = (members: readonly unknown[]) => members.length >= 2;

/** Hidden list after closing the card for a space. */
export const withHidden = (hidden: readonly string[], id: string) => (hidden.includes(id) ? [...hidden] : [...hidden, id]);
/** Hidden list after Undo. */
export const withoutHidden = (hidden: readonly string[], id: string) => hidden.filter((x) => x !== id);

/**
 * First value before any Pro ask (new-user review 2026-12-16): until you have
 * marked some time yourself (free, busy or a painted shift), Today shows no Pro
 * prompt, no "Part of Pro" lock and no locked budget card.
 */
export const hasMarkedTime = (availability: readonly { memberId: string }[], me: string) => availability.some((a) => a.memberId === me);
