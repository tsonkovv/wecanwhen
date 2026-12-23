"use client";
/**
 * A card that comes and goes on a page (WCW-219): closed, it folds shut and what is under it
 * comes up with it instead of jumping a card's height in one frame. Give it the card, or null
 * when there is nothing to show. What is there when the screen opens is simply there; a card
 * that comes later, or back with Undo, unfolds. Styles: .fold in shell.css.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Keep, useLeaving } from "./Sheet";

/** The fold's own length (--dur-move), and a little over. */
const FOLD_MS = 460;

export function Fold({ children }: { children: ReactNode }) {
  const show = children !== null && children !== undefined && children !== false;
  const [atFirst] = useState(show);
  const [left, setLeft] = useState(false);
  const leaving = useLeaving(show, FOLD_MS);
  if (leaving && !left) setLeft(true);
  const state = !show ? "leaving" : left || !atFirst ? "back" : undefined;
  const card = useRef<HTMLDivElement>(null);
  // The space the page leaves between its cards folds away too, or the last bit would still be a hop.
  useLayoutEffect(() => {
    const el = card.current;
    if (state && el?.parentElement) el.style.setProperty("--fold-gap", getComputedStyle(el.parentElement).rowGap.replace("normal", "0px"));
  }, [state]);
  if (!show && !leaving) return null;
  return (
    <div ref={card} className="fold" data-state={state} inert={!show}>
      <div className="fold-in"><Keep frozen={!show}>{children}</Keep></div>
    </div>
  );
}
