"use client";
import { useLayoutEffect, useRef } from "react";
import { EASE_OUT } from "@/lib/spring";

/**
 * What a filter changes settles in together instead of blinking (WCW-219): put the ref on the
 * part of the page the filter is about and pass what was picked. Opacity only, and never when
 * the screen opens.
 */
export function useSettle<T extends HTMLElement>(picked: unknown) {
  const area = useRef<T>(null);
  const was = useRef(picked);
  useLayoutEffect(() => {
    if (was.current === picked) return;
    was.current = picked;
    area.current?.animate?.([{ opacity: 0.2 }, { opacity: 1 }], { duration: 220, easing: EASE_OUT });
  }, [picked]);
  return area;
}
