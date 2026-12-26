"use client";
/**
 * What a kept week is for (WCW-249): people picked Dinner on the link, so Find time doesn't ask them
 * again. Held for this tab only, never in the address (an idea can be anything somebody typed).
 */
const KEY = "wcw-kept-idea";
export type KeptIdea = { spaceId: string; title: string };

export function keepIdea(idea: KeptIdea | null): void {
  try {
    if (idea?.title) sessionStorage.setItem(KEY, JSON.stringify(idea));
    else sessionStorage.removeItem(KEY);
  } catch { /* blocked storage: the plan starts without a name, as before */ }
}

export function keptIdea(): KeptIdea | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return x && typeof x.spaceId === "string" && typeof x.title === "string" ? { spaceId: x.spaceId, title: x.title } : null;
  } catch { return null; }
}
