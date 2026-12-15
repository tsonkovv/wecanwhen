/**
 * Who may add detail to a to-do (WCW-D65: type, time, place, notes, only me are Pro).
 * Same rule the database enforces in private.task_details_allowed(): this space has
 * Pro, or any space the person is in does. A UI hint only; the server re-checks.
 * Pro isn't on sale yet, so this is false for everyone until it is.
 * NEXT_PUBLIC_PRO_PREVIEW=1 at build time unlocks it for previews and screenshots;
 * release builds never set it. Swap for the shared Pro check (brain T-039) when it lands.
 */
import { useProSpaces } from "./proSpaces";

export const PRO_PREVIEW = process.env.NEXT_PUBLIC_PRO_PREVIEW === "1";

export function canAddDetails(spaceId: string | undefined, mySpaceIds: string[], pros: ReadonlySet<string>, preview = PRO_PREVIEW): boolean {
  if (preview) return true;
  return (!!spaceId && pros.has(spaceId)) || mySpaceIds.some((id) => pros.has(id));
}

export function useCanAddDetails(spaceId: string | undefined, mySpaceIds: string[]): boolean {
  return canAddDetails(spaceId, mySpaceIds, useProSpaces());
}
