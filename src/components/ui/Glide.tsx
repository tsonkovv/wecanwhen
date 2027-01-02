"use client";
/**
 * One gliding area for the whole screen (WCW-219). When a list or a fold changes size, what is
 * above and below it moves there with it instead of jumping: a ticked to-do on Today leaves and
 * the cards under it close the gap. Astryx does the moving; it wants one handle for the area
 * that scrolls, so <main> makes it and every list and Collapsible asks for it:
 * `<List animatedLayout={useGlide()}>`. Reduced motion is Astryx's own: nothing moves.
 */
import { createContext, useContext, useRef, type ReactNode } from "react";
import { useAnimatedLayout, type AnimatedLayout } from "@astryxdesign/core/hooks";

const Area = createContext<AnimatedLayout | undefined>(undefined);

export function Main({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const glide = useAnimatedLayout({ containerRef: ref });
  return (
    <Area value={glide}>
      <main id="main" ref={ref} className="main">{children}</main>
    </Area>
  );
}

/** The screen's gliding area, for `animatedLayout`. */
export const useGlide = () => useContext(Area);
