"use client";
/**
 * The filled pill behind the chosen day in a row of days (WCW-219): it slides to the next one
 * instead of going out here and coming on there. First child of the row; the chosen button is
 * the one with `aria-pressed="true"`. At rest the button wears its own fill and this is gone;
 * only while it slides do they trade places, so nothing depends on it. A tap on a third day
 * mid-slide sends it on from where it is.
 */
import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/prefs";
import { EASE_OUT } from "@/lib/spring";

export function SlidingPill({ at }: { at: string }) {
  const pill = useRef<HTMLElement>(null);
  const was = useRef<number | null>(null);
  const slide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = pill.current, row = el?.parentElement;
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el || !row || !chosen) { was.current = null; return; }
    // Everything is read before anything moves, so the browser lays the row out once.
    const from = slide.current ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 : was.current;
    const to = chosen.offsetLeft, wide = chosen.offsetWidth;
    was.current = to;
    if (from === null || from === to || prefersReducedMotion() || typeof el.animate !== "function") return;
    slide.current?.cancel();
    row.dataset.sliding = "";
    el.style.width = `${wide}px`;
    const a = el.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 310, easing: EASE_OUT, fill: "both" });
    slide.current = a;
    a.onfinish = () => { if (slide.current !== a) return; slide.current = null; delete row.dataset.sliding; a.cancel(); };
  }, [at]);
  return <i ref={pill} className="slide-pill" aria-hidden />;
}
