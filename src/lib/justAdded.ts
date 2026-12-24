import { useEffect } from "react";

/**
 * The thing just added from the Add sheet, so the list you land on can bring its
 * row into view and tint it once (WCW-216). Several at once: the first comes into
 * view and all of them are tinted. Kept in memory only.
 */
let ids: string[] = [];
const EVT = "wcw-just-added";

export function markJustAdded(next: string | string[]): void {
  ids = [next].flat();
  window.dispatchEvent(new Event(EVT));
}

/** Watches for that row while a list is open, also right after the list itself opens. */
export function useShowJustAdded(): void {
  useEffect(() => {
    let timer = 0;
    const show = (tries = 20) => {
      if (!ids.length) return;
      const rows = ids.map((id) => document.querySelector<HTMLElement>(`main [data-hold-key="${CSS.escape(id)}"]`)).filter((x) => !!x);
      const row = rows[0];
      // The sheet is still closing or the row isn't drawn yet: look again shortly.
      if (!row) { if (tries) timer = window.setTimeout(() => show(tries - 1), 60); return; }
      ids = [];
      row.scrollIntoView({ block: "center" });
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
