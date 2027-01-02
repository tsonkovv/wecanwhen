"use client";
import { useEffect } from "react";

/**
 * Keeps the tab title at `want` (in the app language). Next's metadata puts its own
 * fixed English <title> back after a page commits, so it is re-applied whenever the
 * head changes. `null` leaves the title alone (e.g. while the language loads).
 */
export function useDocTitle(want: string | null) {
  useEffect(() => {
    if (want === null) return;
    const apply = () => { if (document.title !== want) document.title = want; };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => watch.disconnect();
  }, [want]);
}
