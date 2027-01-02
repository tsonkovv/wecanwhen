/**
 * The kind of space someone came for (Simplify item 9, WCW-185): pages that send people
 * to the app add `?for=couple|household|friends|family|trip`. Read once, kept for this
 * tab so the sign-in steps in between don't lose it. Nothing is stored past the tab.
 */
import { entryKindOf, type EntryKind } from "@/lib/domain/simplify";

const KEY = "wcw.entryKind";

export function readEntryKind(): EntryKind | null {
  if (typeof window === "undefined") return null;
  try {
    const fromUrl = entryKindOf(new URLSearchParams(window.location.search).get("for"));
    if (fromUrl) { sessionStorage.setItem(KEY, fromUrl); return fromUrl; }
    return entryKindOf(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}
