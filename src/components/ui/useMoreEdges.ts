import { useLayoutEffect, type RefObject } from "react";

/**
 * Says on a sideways row which side has more (data-more), so its edge fades there instead of
 * cutting a word in half: "0" for 09:00 (WCW-220). Measured, not guessed: a row that fits fades nowhere.
 */
export function useMoreEdges(ref: RefObject<HTMLElement | null>, shown = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !shown) return;
    const mark = () => {
      const at = Math.abs(el.scrollLeft), room = el.scrollWidth - el.clientWidth;
      const more = `${at > 2 ? "before" : ""} ${at < room - 2 ? "after" : ""}`.trim();
      if (el.dataset.more !== more) el.dataset.more = more;
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    return () => { el.removeEventListener("scroll", mark); window.removeEventListener("resize", mark); };
  }, [ref, shown]);
}
