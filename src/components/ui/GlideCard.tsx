"use client";
/**
 * The card around something that glides: a list you tick things off, questions that fold open
 * (WCW-219). Astryx moves the rows, and everything under the card, but the card itself took its
 * new height in one frame: tick a to-do and the last row was cut off, then slid back into view.
 * Here the card's edge travels with them, on the same curve. What it is taller or shorter by on
 * the way is taken back as margin, so for the rest of the page it already has its new size.
 */
import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { Card } from "@astryxdesign/core/Card";
import { prefersReducedMotion } from "@/lib/prefs";
import { EASE_OUT } from "@/lib/spring";

/** "410ms" in the source, ".41s" once the CSS is minified. */
const ms = (time: string) => parseFloat(time) * (time.trim().endsWith("ms") ? 1 : 1000) || 410;

/**
 * What unfolds inside a row takes its room at once, and the rows under it make it at once: `start` it with the tap, and for as
 * long as it `isOn` the card's edge goes with them instead of gliding after them. `const [hop] = useState(newHop)`.
 */
export interface Hop { start: () => void; isOn: () => boolean }
const HOP_MS = 500;
export function newHop(): Hop {
  let at = 0;
  return { start: () => { at = Date.now(); }, isOn: () => Date.now() - at < HOP_MS };
}

export function GlideCard({ children, hop, ...rest }: Omit<ComponentProps<typeof Card>, "ref" | "height"> & { hop?: Hop }) {
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = card.current, inside = body.current;
    if (!box || !inside || typeof ResizeObserver === "undefined" || typeof box.animate !== "function") return;
    const size = () => box.getBoundingClientRect();
    let was: DOMRect | undefined;
    let edge: Animation | null = null;
    const watch = new ResizeObserver(() => {
      // From where the edge is now: half-way through the last change, or where that one left it.
      const from = edge ? size().height : was?.height;
      edge?.cancel();
      edge = null;
      const before = was;
      was = size();
      const to = was.height;
      // Another width (a turned phone) is another layout, not a row that came or went.
      if (from === undefined || !before || Math.abs(before.width - was.width) > 0.5 || Math.abs(from - to) < 1 || prefersReducedMotion() || hop?.isOn()) return;
      const theme = getComputedStyle(box);
      const mine = edge = box.animate(
        [{ height: `${from}px`, marginBlockEnd: `${to - from}px` }, { height: `${to}px`, marginBlockEnd: "0px" }],
        // The curve Astryx moves the rows on.
        { duration: ms(theme.getPropertyValue("--duration-medium")), easing: theme.getPropertyValue("--ease-move").trim() || EASE_OUT },
      );
      // And in step with them: they set off together on the next frame, so the edge waits for one of them.
      mine.pause();
      mine.onfinish = () => { if (edge === mine) edge = null; };
      const rows = inside.getAnimations({ subtree: true }).filter((a) => a.constructor === Animation && (a.startTime === null || Number(document.timeline.currentTime) - Number(a.startTime) < 50));
      const setOff = (tries: number) => requestAnimationFrame(() => {
        if (edge !== mine) return;
        const start = rows.find((a) => a.startTime !== null)?.startTime;
        if (start !== undefined && start !== null) mine.startTime = start;
        else if (rows.length && tries) setOff(tries - 1);
        else mine.play();
      });
      setOff(2);
    });
    watch.observe(inside);
    return () => { watch.disconnect(); edge?.cancel(); };
  }, [hop]);
  return <Card {...rest} ref={card}><div ref={body}>{children}</div></Card>;
}
