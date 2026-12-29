"use client";
/**
 * Words that change into other words (WCW-255): "Share with Home" becomes "Shared". The letters both
 * have slide to their new place, the others fade in from a blur. The new words are the real text all
 * along; only the picture of the change lies over the button, out of the way of taps and readers.
 * Reduced motion: simply the new words.
 */
import { useLayoutEffect, useRef } from "react";
import { sharedLetters } from "@/lib/letters";
import { prefersReducedMotion } from "@/lib/prefs";
import { EASE_OUT } from "@/lib/spring";

const SLIDE_MS = 280, GO_MS = 120, COME_MS = 200;

type Letter = { x: number; y: number; high: number };
type Words = { text: string; at: Letter[] };

/** Where each letter stands in its button, without the dip of the finger on it. */
function read(host: HTMLElement, button: HTMLElement): Words {
  const node = host.firstChild, text = host.textContent ?? "";
  if (!node) return { text, at: [] };
  const box = button.getBoundingClientRect(), dip = box.width / button.offsetWidth || 1;
  const range = document.createRange();
  let i = 0;
  const at = [...text].map((c) => {
    range.setStart(node, i);
    range.setEnd(node, i += c.length);
    const r = range.getBoundingClientRect();
    return { x: (r.left - box.left) / dip, y: (r.top - box.top) / dip, high: r.height / dip };
  });
  return { text, at };
}

export function MorphText({ text }: { text: string }) {
  const host = useRef<HTMLSpanElement>(null);
  const was = useRef<Words | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const el = host.current, button = el?.closest<HTMLElement>("button, a");
    if (!el || !button) return;
    const before = was.current, now = read(el, button);
    was.current = now;
    const moved = before && (before.text !== now.text || before.at.some((l, i) => Math.abs(l.x - now.at[i]!.x) > 1));
    if (!before || !moved || !before.at.length || prefersReducedMotion() || typeof el.animate !== "function") return;
    stop.current?.();
    const over = document.createElement("span");
    over.className = "morph-over";
    over.setAttribute("aria-hidden", "true");
    over.style.font = getComputedStyle(el).font;
    const put = (words: Words, from: number, length: number) => {
      const i = document.createElement("i"), l = words.at[from]!;
      i.textContent = [...words.text].slice(from, from + length).join("");
      i.style.cssText = `left:${l.x}px;top:${l.y}px;line-height:${l.high}px`;
      over.append(i);
      return i;
    };
    const kept = sharedLetters(before.text, now.text);
    const all: Animation[] = [];
    for (const k of kept) {
      const a = before.at[k.from]!, b = now.at[k.to]!;
      all.push(put(now, k.to, k.length).animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px)` }, { transform: "none" }], { duration: SLIDE_MS, easing: EASE_OUT, fill: "both" }));
    }
    // What is between the shared pieces, in the old words and in the new.
    const between = (words: Words, side: "from" | "to") => {
      let i = 0;
      return [...kept.map((k) => ({ start: k[side], end: k[side] + k.length })), { start: words.at.length, end: 0 }].flatMap((k) => {
        const piece = { from: i, length: k.start - i };
        i = k.end;
        return piece.length > 0 ? [piece] : [];
      });
    };
    for (const p of between(before, "from")) {
      all.push(put(before, p.from, p.length).animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(3px)" }], { duration: GO_MS, easing: "ease-out", fill: "both" }));
    }
    for (const p of between(now, "to")) {
      all.push(put(now, p.from, p.length).animate([{ opacity: 0, filter: "blur(4px)" }, { opacity: 1, filter: "blur(0)" }], { duration: COME_MS, delay: 80, easing: "ease-out", fill: "both" }));
    }
    if (getComputedStyle(button).position === "static") button.style.position = "relative";
    el.style.opacity = "0";
    button.append(over);
    const end = () => { stop.current = null; all.forEach((a) => a.cancel()); over.remove(); el.style.opacity = ""; };
    stop.current = end;
    void Promise.all(all.map((a) => a.finished)).then(() => { if (stop.current === end) end(); }, () => undefined);
  });
  useLayoutEffect(() => () => stop.current?.(), []);
  return <span ref={host}>{text}</span>;
}
