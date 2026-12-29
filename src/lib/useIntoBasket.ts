"use client";
/**
 * What you tick on the shopping list goes into the basket, and you see it go (WCW-255): once the
 * row's beat is over its name lifts off like a slip of paper, goes round in an arc and lies down in
 * its new row, and the count over the basket goes up as it lands. With that row off the screen it
 * goes to the count itself. The list has already changed by then and nothing waits for the flight.
 * No flight with neither on screen, with reduced motion, or for what somebody else bought (that has
 * its own replay, useListReplay.ts).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { onTop } from "./onTop";
import { throwAt } from "./path";
import { prefersReducedMotion } from "./prefs";
import { onLeave, type Row } from "./ticking";

const FLIGHT_MS = 480;
/** How long a row may still be fading where it was, at most. */
const GONE_MS = 600;
/** Several ticked in a row leave together: each a moment after the one before, the first few only. */
const APART_MS = 90, MOST = 4;
/** The tab bar's place at the bottom of a phone: what is under it isn't seen. */
const BAR = 92;
/** Where the page stops being seen: at the tab bar, or at the analytics question while it waits over it. */
const floor = () => Math.min(window.innerHeight - BAR, document.querySelector(".consent-card")?.getBoundingClientRect().top ?? Infinity);

type Lifted = { id: string; name: string; words: HTMLElement; box: DOMRect; font: string; colour: string; lines: number };

/** A row's name. While it moves over the row is there twice, fading above and new below: the last one. */
const nameOf = (id: string) => [...document.querySelectorAll<HTMLElement>(`main [data-hold-key="${CSS.escape(id)}"] .strike`)].at(-1);
const seen = (box: DOMRect | undefined): box is DOMRect => !!box?.width && box.top > 0 && box.bottom < floor();

/** A sheet or an item's menu lies over the list: nothing flies there. */
const covered = () => !!document.querySelector("dialog:modal, .item-spotlight");

/** `basket`: the heading with the count. Returns how many are in the basket as you see it: those in the air not yet. */
export function useIntoBasket(inside: Row[], basket: React.RefObject<HTMLElement | null>): number {
  const lifted = useRef<Lifted[]>([]);
  const [flying, setFlying] = useState(0);

  useEffect(() => onLeave((rows) => {
    if (prefersReducedMotion() || covered()) return;
    lifted.current = rows.filter((r) => !r.sitsDone).flatMap((r) => {
      const words = nameOf(r.row.id), box = words?.getBoundingClientRect();
      if (!words || !seen(box)) return [];
      const { font, color, lineHeight } = getComputedStyle(words);
      return { id: r.row.id, name: words.textContent ?? "", words, box, font, colour: color, lines: Math.round(box.height / parseFloat(lineHeight)) || 1 };
    }).slice(0, MOST);
    // Already up as the list changes, so the figure stands until the first one lands.
    const up = lifted.current.length;
    setFlying((n) => n + up);
  }), []);

  useLayoutEffect(() => {
    if (!lifted.current.length) return;
    const off = lifted.current.filter((x) => inside.some((r) => r.id === x.id)), all = lifted.current.length;
    lifted.current = [];
    // The heading's last figure is the count; the words before it change with the language.
    const count = [...basket.current?.querySelectorAll<HTMLElement>(".roll-figure") ?? []].at(-1);
    const flights = off.flatMap((x, i) => {
      const row = nameOf(x.id), mine = row !== x.words && seen(row?.getBoundingClientRect());
      const to = mine ? row : seen(count?.getBoundingClientRect()) ? count : undefined;
      if (!to) return [];
      const slip = document.createElement("div");
      slip.className = "slip";
      slip.setAttribute("aria-hidden", "true");
      slip.style.cssText = `font:${x.font};color:${x.colour};${x.lines > 1 ? `width:${x.box.width + 26}px;white-space:normal` : `max-width:${x.box.width + 26}px`};--wait:${i * APART_MS}ms`;
      const words = document.createElement("span");
      words.className = "strike";
      words.dataset.on = "true";
      words.textContent = x.name;
      slip.append(words);
      onTop(slip);
      // The name is in one place only: gone from the row that fades, not yet in the new one.
      x.words.style.visibility = "hidden";
      if (mine) to.style.visibility = "hidden";
      return [{ slip, to, old: x.words, scale: mine ? 1 : 0.3, from: x.box, wide: slip.offsetWidth, high: slip.offsetHeight, wait: i * APART_MS, round: off.length > 1 ? 0.4 + (0.8 * i) / (off.length - 1) : 1 }];
    });
    let up = flights.length;
    if (up < all) setFlying((n) => n - (all - up));
    if (!up) return;
    let start = 0;
    // Frame by frame, because the place it goes to is still on its way too: the list closes up above it.
    const fly = (now: number) => {
      start ||= now;
      for (const f of flights) {
        if (!f.slip.isConnected) continue;
        const t = Math.max(0, now - start - f.wait) / FLIGHT_MS, box = f.to.getBoundingClientRect();
        const from = { x: f.from.left + f.from.width / 2, y: f.from.top + f.from.height / 2, scale: 1 };
        const to = { x: box.left + box.width / 2, y: box.top + box.height / 2, scale: f.scale };
        const p = throwAt(from, to, 26, f.scale === 1 ? Math.min(70, Math.abs(to.y - from.y) * 0.3) * f.round : 0, t);
        // It is there; or what it flies to went away, under the tab bar or the question over it, or under something that was opened.
        if (t >= 1 || !f.to.isConnected || p.y + (f.from.height / 2) * p.scale > floor() || covered()) {
          f.to.style.visibility = "";
          // A slow phone is still fading the row it left: its name comes back only if the row does (Undo).
          if (f.to.isConnected && f.old.isConnected) window.setTimeout(() => { f.old.style.visibility = ""; }, GONE_MS);
          else f.old.style.visibility = "";
          f.slip.remove();
          up -= 1;
          setFlying((n) => n - 1);
          continue;
        }
        f.slip.style.transform = `translate(${p.x - f.wide / 2}px, ${p.y - f.high / 2}px) scale(${p.scale})`;
      }
      if (up) requestAnimationFrame(fly);
    };
    fly(performance.now());
  }, [inside, basket]);

  // The first one in is what the heading is there for: "0" would only blink.
  return Math.max(1, inside.length - flying);
}
