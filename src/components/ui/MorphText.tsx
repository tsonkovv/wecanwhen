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
/** `wide`: the button. `mark`: the middle of the ring beside the words. `cut`: the label that doesn't fit, and from where to where it is seen. */
type Words = { text: string; at: Letter[]; wide: number; mark?: number; cut?: { label: HTMLElement; from: number; to: number } };

/** Where each letter stands in its button, without the dip of the finger on it. No letters: the words simply change. */
function read(host: HTMLElement, button: HTMLElement): Words {
  const node = host.firstChild, text = host.textContent ?? "", wide = button.offsetWidth;
  // A browser that translates the page puts its own elements around the words.
  if (!(node instanceof Text) || node.data !== text) return { text, wide, at: [] };
  const box = button.getBoundingClientRect(), dip = box.width / wide || 1;
  const range = document.createRange();
  let i = 0;
  const at = [...text].map((c) => {
    range.setStart(node, i);
    range.setEnd(node, i += c.length);
    const r = range.getBoundingClientRect();
    return { x: (r.left - box.left) / dip, y: (r.top - box.top) / dip, high: r.height / dip };
  });
  const ring = button.querySelector(".done-mark"), r = ring?.getBoundingClientRect();
  // Where it belongs, not where it may still be on its way.
  const mark = ring && r ? (r.left + r.width / 2 - box.left) / dip - new DOMMatrix(getComputedStyle(ring).transform).m41 : undefined;
  let label: HTMLElement | null = host;
  while (label && label !== button && label.scrollWidth <= label.clientWidth + 1) label = label.parentElement;
  if (!label || label === button) return { text, wide, at, mark };
  const seen = label.getBoundingClientRect();
  return { text, wide, at, mark, cut: { label, from: (seen.left - box.left) / dip, to: (seen.right - box.left) / dip } };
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
    if (!before?.at.length || !now.at.length) return;
    // The same words in a button of another width: the phone was turned, nothing happened to them.
    const moved = before.text !== now.text || (before.wide === now.wide && before.at.some((l, i) => Math.abs(l.x - now.at[i]!.x) > 1));
    if (!moved || prefersReducedMotion() || typeof el.animate !== "function") return;
    stop.current?.();
    const over = document.createElement("span");
    over.className = "morph-over";
    over.setAttribute("aria-hidden", "true");
    over.style.font = getComputedStyle(el).font;
    if (before.cut || now.cut) {
      const both = [before.cut, now.cut].filter((c) => !!c), from = Math.min(...both.map((c) => c.from)), to = Math.max(...both.map((c) => c.to));
      over.style.clipPath = `inset(-1em ${now.wide - to}px -1em ${from}px)`;
    }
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
    // The ring goes along with the words, so one never lies over the other.
    if (before.mark !== undefined && now.mark !== undefined && Math.abs(before.mark - now.mark) > 1) {
      all.push(button.querySelector(".done-mark")!.animate([{ transform: `translateX(${before.mark - now.mark}px)` }, { transform: "none" }], { duration: SLIDE_MS, easing: EASE_OUT }));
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
    const hidden = now.cut?.label ?? el; // with its "…"
    hidden.style.opacity = "0";
    button.append(over);
    const end = () => { stop.current = null; all.forEach((a) => a.cancel()); over.remove(); hidden.style.opacity = ""; };
    stop.current = end;
    void Promise.all(all.map((a) => a.finished)).then(() => { if (stop.current === end) end(); }, () => undefined);
  });
  useLayoutEffect(() => () => stop.current?.(), []);
  return <span ref={host}>{text}</span>;
}
