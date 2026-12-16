/**
 * Invite first (WCW-084, stranger review 2026-12-15): a shared space you made
 * and nobody else is in yet can't find time, count votes or split a bill.
 * Today asks for the people before anything else, and holds back the Pro ask
 * for that space until there is someone to share Pro with.
 * Pure: no React, no storage.
 */
type SpaceLike = { id: string; name: string; kind: string; owner: string; members: unknown[]; createdAt: number };

/**
 * The shared space Today should ask you to fill, or null. Follows the space filter when one is picked.
 * Spaces in `hidden` were closed with the card's X (WCW-090) and are skipped.
 */
export function spaceToFill<S extends SpaceLike>(
  spaces: readonly S[],
  me: string,
  activeId: string | null,
  hidden: readonly string[] = [],
): S | null {
  const lone = spaces
    .filter((x) => x.kind !== "personal" && x.owner === me && x.members.length < 2 && !hidden.includes(x.id))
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
