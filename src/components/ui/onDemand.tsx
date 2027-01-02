"use client";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";

const AGAIN_MS = 2000;

/**
 * A part of a screen that shows only after a tap, so it is downloaded on its own instead of with the
 * page (WCW-269). Made once, outside the component: `const DayField = onDemand(() => import("…").then((m) => m.DateInput), <FieldToCome />)`.
 * `meanwhile` stands in until it is here, as tall as the part, so nothing jumps.
 * `ahead()` starts the download before the tap: call it where the tap has just become possible.
 *
 * Not next/dynamic: Suspense holds revealed content back about 300 ms, and a download that fails
 * would take the whole screen with it. Here the screen stays and the part is asked for again.
 */
export function onDemand<P extends object>(load: () => Promise<ComponentType<P>>, meanwhile: ReactNode) {
  let part: ComponentType<P> | null = null;
  let loading: Promise<void> | null = null;
  const get = () =>
    (loading ??= load().then(
      (loaded) => { part = loaded; },
      (e) => { loading = null; throw e; },
    ));

  function Part(props: P) {
    const [Here, setHere] = useState(() => part);
    useEffect(() => {
      if (Here) return;
      let live = true;
      let again: ReturnType<typeof setTimeout> | undefined;
      const attempt = () => {
        get().then(
          () => { if (live) setHere(() => part); },
          () => { if (live) again = setTimeout(attempt, AGAIN_MS); },
        );
      };
      attempt();
      return () => { live = false; clearTimeout(again); };
    }, [Here]);
    return Here ? <Here {...props} /> : meanwhile;
  }
  return Object.assign(Part, { ahead: () => { get().catch(() => {}); } });
}
