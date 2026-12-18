"use client";

import { useEffect, useRef } from "react";

/** How long each screen stays up while the tour plays itself (ms). Matches --tour-ms in landing.css. */
const STEP_MS = 3800;

/**
 * Brings the hero tour (HeroTour.tsx) to life. The server HTML already works:
 * a sideways row of screens that snaps, tabs that link to them. This adds:
 * - tabs that switch the screen in place (no page jump) and follow a swipe;
 * - autoplay, one screen every few seconds, with the active tab filling like a
 *   story bar. Only while the tour is on screen and the tab is visible; never
 *   with reduced motion. Any touch, wheel, key or tab tap stops it for good.
 */
export function TourPlay() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = ref.current?.closest<HTMLElement>(".lp-tour");
    const track = root?.querySelector<HTMLElement>(".lp-tour-track");
    const tabsBox = root?.querySelector<HTMLElement>(".lp-tour-tabs");
    if (!root || !track || !tabsBox) return;
    const tabs = [...tabsBox.querySelectorAll<HTMLAnchorElement>(".lp-tour-tab")];
    const slides = [...track.querySelectorAll<HTMLElement>(".lp-tour-slide")];
    const reduced = () =>
      matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced";

    let at = 0;
    let timer = 0;
    let playing = false;
    let stopped = reduced();
    let inView = false;

    const mark = (i: number) => {
      at = i;
      tabs.forEach((tab, k) => (k === i ? tab.setAttribute("aria-current", "true") : tab.removeAttribute("aria-current")));
      // Keep the active tab in sight inside its own row, without moving the page.
      const tab = tabs[i];
      if (tab && tabsBox.scrollWidth > tabsBox.clientWidth) {
        const left = tab.offsetLeft - (tabsBox.clientWidth - tab.offsetWidth) / 2;
        tabsBox.scrollTo({ left, behavior: reduced() ? "auto" : "smooth" });
      }
    };
    const go = (i: number) => {
      mark(i);
      track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: reduced() ? "auto" : "smooth" });
    };

    const schedule = () => {
      window.clearTimeout(timer);
      const run = !stopped && inView && document.visibilityState === "visible";
      if (run !== playing) root.classList.toggle("is-auto", run);
      playing = run;
      if (!run) return;
      // Restart the active tab's fill so it matches the timer.
      root.classList.remove("is-tick");
      void root.offsetWidth;
      root.classList.add("is-tick");
      timer = window.setTimeout(() => { go((at + 1) % slides.length); schedule(); }, STEP_MS);
    };
    const stop = () => { if (stopped) return; stopped = true; schedule(); };

    const onTab = (e: MouseEvent) => {
      const i = tabs.indexOf(e.currentTarget as HTMLAnchorElement);
      if (i < 0) return;
      e.preventDefault();
      stop();
      go(i);
    };
    tabs.forEach((tab) => tab.addEventListener("click", onTab));

    // A swipe moves the track: follow it with the tabs.
    const seen = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((x) => x.isIntersecting && x.intersectionRatio > 0.6)[0];
        if (best) { const i = slides.indexOf(best.target as HTMLElement); if (i >= 0 && i !== at) mark(i); }
      },
      { root: track, threshold: [0.6] },
    );
    slides.forEach((s) => seen.observe(s));

    const onScreen = new IntersectionObserver((e) => { inView = e.some((x) => x.isIntersecting); schedule(); }, { threshold: 0.4 });
    onScreen.observe(track);

    const onVis = () => schedule();
    document.addEventListener("visibilitychange", onVis);
    const opts = { passive: true } as const;
    track.addEventListener("pointerdown", stop, opts);
    track.addEventListener("touchstart", stop, opts);
    track.addEventListener("wheel", stop, opts);
    root.addEventListener("keydown", stop);

    return () => {
      window.clearTimeout(timer);
      tabs.forEach((tab) => tab.removeEventListener("click", onTab));
      seen.disconnect();
      onScreen.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      track.removeEventListener("pointerdown", stop);
      track.removeEventListener("touchstart", stop);
      track.removeEventListener("wheel", stop);
      root.removeEventListener("keydown", stop);
    };
  }, []);

  return <span ref={ref} hidden />;
}
