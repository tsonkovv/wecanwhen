"use client";
import { backFrom, pathOf, visit, type Stop } from "@/lib/domain/trail";

/** The screens on the way to this one. In memory only: a reload starts a new one. */
let trail: Stop[] = [];
let stepBack: Stop | null = null;
const watching = new Set<() => void>();
export const onTrail = (fn: () => void) => { watching.add(fn); return () => { watching.delete(fn); }; };

const address = () => window.location.pathname + window.location.search;

/**
 * Remembers the spot you are leaving: a space's open tab is in its address, and changes without a new
 * screen. A tap inside a sheet says nothing about the page under it, which may be held still for it.
 */
function noteHere(e: MouseEvent) {
  const top = trail.at(-1);
  const onPage = !(e.target instanceof Element && e.target.closest("dialog"));
  if (top) trail[trail.length - 1] = { at: address(), y: onPage ? window.scrollY : top.y };
}

/** Starts the trail (PageTransition, once). Listens before any link or button acts on the tap. */
export function startTrail() {
  if (!trail.length) trail = visit(trail, address());
  document.addEventListener("click", noteHere, true);
  return () => document.removeEventListener("click", noteHere, true);
}

/** A new screen is up. Says whether you got here by its back link, and puts you where you were on it. */
export function arrived(): "back" | null {
  trail = visit(trail, address());
  watching.forEach((fn) => fn());
  const back = stepBack;
  stepBack = null;
  // Changed your mind on the way and tapped something else: then this is not where the link led.
  if (!back || pathOf(back.at) !== pathOf(address())) return null;
  window.scrollTo(0, back.y);
  return "back";
}

export const cameFrom = (path: string, home?: string) => backFrom(trail, path, home);
export const goingBackTo = (stop: Stop) => { stepBack = stop; };
