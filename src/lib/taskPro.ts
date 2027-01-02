/**
 * Who may add detail to a to-do (WCW-D65: type, time, place, notes, only me are Pro).
 * Same rule the database enforces in private.task_details_allowed(): this space has
 * Pro (or a WCW-060 free trial), or any space the person is in does. A UI hint only; the server re-checks.
 * Reads the one Pro check (src/lib/pro.ts); NEXT_PUBLIC_PRO_PREVIEW=1 unlocks it for previews.
 */
import { PRO_PREVIEW, useEntitledSpaces } from "./pro";

export function canAddDetails(spaceId: string | undefined, mySpaceIds: string[], pros: ReadonlySet<string>, preview = PRO_PREVIEW): boolean {
  if (preview) return true;
  return (!!spaceId && pros.has(spaceId)) || mySpaceIds.some((id) => pros.has(id));
}

export function useCanAddDetails(spaceId: string | undefined, mySpaceIds: string[]): boolean {
  return canAddDetails(spaceId, mySpaceIds, useEntitledSpaces());
}
