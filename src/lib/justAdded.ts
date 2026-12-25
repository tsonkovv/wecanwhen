import { useEffect } from "react";

/**
 * The thing just added from the Add sheet, so the list you land on can bring its
 * row into view and tint it once (WCW-216). Several at once: the first comes into
 * view and all of them are tinted. Kept in memory only. A row without a hold menu carries
 * its id as `data-added-key`.
 */
let ids: string[] = [];
const EVT = "wcw-just-added";

export function markJustAdded(next: string | string[]): void {
  ids = [next].flat();
  window.dispatchEvent(new Event(EVT));
}

/** The same once the sheet it was added in is gone: closing hands the focus back to the button that opened it, and the page goes there with it. */
export function markAfterSheet(id: string, tries = 40): void {
  if (tries && document.querySelector("dialog[open]")) window.setTimeout(() => markAfterSheet(id, tries - 1), 50);
  else markJustAdded(id);
}

/** Watches for that row while a list is open, also right after the list itself opens. */
export function useShowJustAdded(): void {
  useEffect(() => {
    let timer = 0;
    const show = (tries = 20) => {
      if (!ids.length) return;
      const rows = ids.map((id) => document.querySelector<HTMLElement>(`main :is([data-hold-key="${CSS.escape(id)}"], [data-added-key="${CSS.escape(id)}"])`)).filter((x) => !!x);
      const row = rows[0];
      // The sheet is still closing or the row isn't drawn yet: look again shortly.
      if (!row) { if (tries) timer = window.setTimeout(() => show(tries - 1), 60); return; }
      ids = [];
      // Clear of the toast and the tab bar already: then the page stays where it is.
      const at = row.getBoundingClientRect();
      if (at.top < 16 || at.bottom > window.innerHeight - 200) row.scrollIntoView({ block: "center" });
      // Costs: show the whole total too, whenever it fits above the row (tab bar and toast need ~200 px).
      const total = document.querySelector<HTMLElement>("main [data-list-top]");
      if (total && row.getBoundingClientRect().bottom - total.getBoundingClientRect().top < window.innerHeight - 200) window.scrollBy(0, total.getBoundingClientRect().top - 16);
      for (const x of rows) x.classList.add("is-just-added");
      window.setTimeout(() => { for (const x of rows) x.classList.remove("is-just-added"); }, 2400);
    };
    const again = () => { clearTimeout(timer); show(); };
    again();
    window.addEventListener(EVT, again);
    return () => { clearTimeout(timer); window.removeEventListener(EVT, again); };
  }, []);
}
