"use client";
import { ViewTransition, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { screenMove } from "@/lib/domain/screenMove";
import { arrived, startTrail } from "@/lib/trail";

/**
 * Page changes. The nav and its tab pill stay outside, as the fixed reference point.
 *
 * Each screen has a name of its own ("page-app-space"), so the browser treats the one you
 * leave and the one you open as two things. With one shared name it paired them and carried
 * the old screen to the new one's place: open anything while scrolled down and the whole page
 * flew past by as much as you had scrolled (WCW-219). Now the old one fades where it is.
 *
 * Which way the new one comes in (html[data-move], globals.css): in place for a tab, from the
 * side for something you open, back the other way going up. Browsers without the View
 * Transitions API simply swap pages, and so does the browser's own back swipe, which already
 * moves the screen itself.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const before = useRef(pathname);
  useEffect(startTrail, []);
  // A layout effect runs inside the transition, before the browser draws the first frame of it.
  useLayoutEffect(() => {
    if (before.current === pathname) return;
    // A back link leaves the way you came in, whichever tab the screen belongs to (WCW-220).
    document.documentElement.dataset.move = arrived() ? "pop" : screenMove(before.current, pathname);
    before.current = pathname;
  }, [pathname]);
  return (
    <ViewTransition key={pathname} name={`page${pathname.replace(/[^a-z0-9]+/gi, "-")}`} enter="page-in" exit="page-out" default="none">
      <div className="page-flow">{children}</div>
    </ViewTransition>
  );
}
