"use client";
/**
 * One thing standing in for another on the same spot (WCW-219): an empty section's "What needs
 * doing?" when the last to-do is ticked, the list again when one is added. The newcomer fades
 * in, and so does something that wasn't there at all (the basket, with the first thing in it).
 * What was there when the screen opened doesn't: content you come back to is simply there.
 */
import { useState, type ReactNode } from "react";

export function Swap({ id, children }: { id: string; children: ReactNode }) {
  const [first] = useState(id);
  const [swapped, setSwapped] = useState(false);
  if (!swapped && id !== first) setSwapped(true);
  if (!children) return null; // nothing to show takes no room, not even a gap
  return <div key={id} className={swapped ? "swap-in" : undefined}>{children}</div>;
}
