/**
 * Invite first (WCW-084, stranger review 2026-12-15): a shared space you made
 * and nobody else is in yet can't find time, count votes or split a bill.
 * Today asks for the people before anything else, and holds back the Pro ask
 * for that space until there is someone to share Pro with.
 * Pure: no React, no storage.
 */
type SpaceLike = { id: string; name: string; kind: string; owner: string; members: unknown[]; createdAt: number };

/** The shared space Today should ask you to fill, or null. Follows the space filter when one is picked. */
export function spaceToFill<S extends SpaceLike>(spaces: readonly S[], me: string, activeId: string | null): S | null {
  const lone = spaces
    .filter((x) => x.kind !== "personal" && x.owner === me && x.members.length < 2)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (activeId) return lone.find((x) => x.id === activeId) ?? null;
  return lone[0] ?? null;
}

/** True when a space has someone besides you, so a Pro ask for it makes sense. */
export const hasCompany = (members: readonly unknown[]) => members.length >= 2;
