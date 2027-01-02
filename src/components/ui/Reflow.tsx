"use client";
/**
 * Rows that come and go inside a sheet make room smoothly (WCW-219).
 *
 * Forms grow as you fill them in: "How many" appears with the first letter, a day field with
 * "Pick day", the split goes away with its switch. The sheet is as tall as what is in it, so it
 * used to jump by a row in one frame, with everything in it. Now its edge glides to the new
 * height, the rows under the change stay with the thumb, and the new row fades in.
 *
 * Measured before the browser paints, moved with the Web Animations API; nothing is kept on the
 * page afterwards. While the sheet itself is still arriving, and with reduced motion, it just
 * takes its size. So does a change that brings no row with it: a longer line, a turned phone.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/prefs";
import { EASE_OUT } from "@/lib/spring";

/** What counts as a row: anything directly in a form or in one of Astryx's stacks. */
const ROWS = "form > *, .astryx-stack > *";
const GLIDE = { duration: 280, easing: EASE_OUT };
/** The sheet's own way in; until then a change of size is part of opening. */
const ARRIVING_MS = 450;

type Seen = { height: number; tops: Map<Element, number> };

function look(el: HTMLElement): Seen {
  const top = el.getBoundingClientRect().top;
  const tops = new Map<Element, number>();
  for (const row of el.querySelectorAll(ROWS)) tops.set(row, row.getBoundingClientRect().top - top);
  return { height: el.offsetHeight, tops };
}

export function Reflow({ isOpen, children }: { isOpen: boolean; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = frame.current, el = body.current;
    if (!isOpen || !box || !el || typeof ResizeObserver === "undefined" || typeof el.animate !== "function") return;
    const openedAt = performance.now();
    let seen: Seen | undefined;
    let edge: Animation | null = null;
    let moving: Animation[] = [];
    const still = () => edge?.playState !== "running";
    const stop = () => { for (const a of moving) a.cancel(); moving = []; box.style.overflowY = ""; };

    const change = () => {
      const was = seen;
      if (!was || performance.now() - openedAt < ARRIVING_MS) return; // the watcher keeps count
      // Where the edge is now: half-way through the last change, or where that one left it.
      const from = still() ? was.height : box.getBoundingClientRect().height;
      stop();
      seen = look(el);
      if (prefersReducedMotion() || Math.abs(from - seen.height) < 1) return;
      // A mouse's scrollbar would blink while the frame is shorter than what is in it.
      if (matchMedia("(pointer: fine)").matches) box.style.overflowY = "clip";
      edge = box.animate([{ height: `${from}px` }, { height: `${seen.height}px` }], GLIDE);
      edge.onfinish = () => { box.style.overflowY = ""; };
      moving.push(edge);
      // Top down: a row inside a row that already moves only needs the rest of its own way.
      const shift = new Map<Element, number>(), fresh = new Set<Element>();
      for (const [row, top] of seen.tops) {
        let around = row.parentElement;
        while (around && around !== el && !seen.tops.has(around)) around = around.parentElement;
        const carried = (around && shift.get(around)) || 0;
        const old = was.tops.get(row);
        if (old === undefined) {
          shift.set(row, carried);
          fresh.add(row);
          if (!around || !fresh.has(around)) moving.push(row.animate([{ opacity: 0 }, { opacity: 1 }], GLIDE));
          continue;
        }
        shift.set(row, old - top);
        const own = old - top - carried;
        if (Math.abs(own) > 0.5) moving.push(row.animate([{ translate: `0 ${own}px` }, { translate: "0 0" }], GLIDE));
      }
    };
    // A row is seen the moment it is put in or taken out, before the browser lays the page out for
    // this frame: the sheet around us then only ever sees its edge travel. Changing the height from
    // a size watcher instead would be a second change in one frame, which browsers report as an error.
    const rows = new MutationObserver(change);
    rows.observe(el, { childList: true, subtree: true });
    // How it stands in between, read once the browser has laid it out anyway: measuring an opening
    // form here ourselves would make the browser work it out twice before the sheet can show.
    const watch = new ResizeObserver(() => { if (still()) seen = look(el); });
    watch.observe(el);
    return () => { rows.disconnect(); watch.disconnect(); stop(); };
  }, [isOpen]);

  return (
    <div ref={frame} inert={!isOpen}>
      <div ref={body}>{children}</div>
    </div>
  );
}
