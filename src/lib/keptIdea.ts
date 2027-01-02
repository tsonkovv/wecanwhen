"use client";
/**
 * What a kept week is for (WCW-249): people picked Dinner on the link, so nothing asks them again. Every form for a
 * plan reads it here and drops it once one is saved: Today's asked, Find time's didn't (WCW-252).
 * Held for this tab only, never in the address (an idea can be anything somebody typed).
 */
const KEY = "wcw-kept-idea";
type KeptIdea = { spaceId: string; title: string };

export function keepIdea(idea: KeptIdea | null): void {
  try {
    if (idea?.title) sessionStorage.setItem(KEY, JSON.stringify(idea));
    else sessionStorage.removeItem(KEY);
  } catch { /* blocked storage: the plan starts without a name, as before */ }
}

/** What the first plan in this space is for, or nothing. */
export function ideaFor(spaceId: string): string {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return x?.spaceId === spaceId && typeof x.title === "string" ? x.title : "";
  } catch { return ""; }
}
/** A plan was saved: the next one starts without a name again. */
export function ideaUsed(spaceId: string): void {
  if (ideaFor(spaceId)) keepIdea(null);
}
