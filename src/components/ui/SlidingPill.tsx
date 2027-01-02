"use client";
/**
 * The filled pill behind the chosen one in a row (WCW-219: days; WCW-226: a space's tabs): it slides
 * to the next one instead of going out here and coming on there. First child of the row; `of` finds
 * the chosen button. At rest the button wears its own fill and this is gone; only while it slides do
 * they trade places, so nothing depends on it. A tap on a third one mid-slide sends it on from where
 * it is. In a row that scrolls (large text) nothing slides: the row itself is moving then.
 * It stretches on its way (WCW-255): the edge in front arrives when it always did, the one behind follows.
 */
import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/prefs";
import { pillPath } from "@/lib/path";

/** Where a box starts in the row, without the dip of the finger on it (a client rect has that in it). */
function startOf(el: HTMLElement, row: HTMLElement) {
  let x = 0;
  for (let e: HTMLElement | null = el; e && e !== row; e = e.offsetParent as HTMLElement | null) x += e.offsetLeft;
  return x;
}

export function SlidingPill({ at, of = '[aria-pressed="true"]' }: { at: string; of?: string }) {
  const pill = useRef<HTMLElement>(null);
  const was = useRef<{ x: number; wide: number } | null>(null);
  const slide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = pill.current, row = el?.parentElement;
    const chosen = row?.querySelector<HTMLElement>(of);
    if (!el || !row || !chosen) { was.current = null; return; }
    // Everything is read before anything moves, so the browser lays the row out once.
    const live = slide.current ? getComputedStyle(el) : null;
    const from = live ? { x: new DOMMatrixReadOnly(live.transform).m41, wide: parseFloat(live.width) } : was.current;
    const to = { x: startOf(chosen, row), wide: chosen.offsetWidth };
    const strip = chosen.parentElement!, scrolls = strip.scrollWidth > strip.clientWidth + 1;
    was.current = to;
    if (!from || from.x === to.x || scrolls || prefersReducedMotion() || typeof el.animate !== "function") return;
    slide.current?.cancel();
    row.dataset.sliding = "";
    const steps = pillPath(from, to).map((p) => ({ transform: `translateX(${p.x}px) scaleY(${p.squash})`, width: `${p.wide}px` }));
    const a = el.animate(steps, { duration: 310, fill: "both" });
    slide.current = a;
    a.onfinish = () => { if (slide.current !== a) return; slide.current = null; delete row.dataset.sliding; a.cancel(); };
  }, [at, of]);
  return <i ref={pill} className="slide-pill" aria-hidden />;
}
