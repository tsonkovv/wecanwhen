"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * The first thing a Home Screen launch shows after iOS's own launch screen
 * (WCW-108). It is the same picture, in the same place (public/splash/,
 * scripts/splash-images.mjs): the app icon on the Paper canvas, light or dark
 * by the phone's setting. iOS hands over to it without a visible change, so
 * there is no blank gap while the app's script starts.
 *
 * Plain HTML and CSS (src/app/app/launch.css): it is in the page before any
 * script runs. If the start takes more than a moment, the two people in the
 * Every cold start opens with a short hello (WCW-148): starting from that exact
 * picture, the smile grins and the two people in the mark hop in turn. If the
 * start takes longer, they keep nodding: something is happening. The curtain
 * lifts once AppGate has drawn the first real screen (`data-app-ready` on
 * <html>) and the hello has played (`data-launch-hello`, set here INTRO_MS
 * after the curtain was first painted, so a slow start waits no longer at all); the
 * icon opens towards you as it fades. If that never comes, it leaves by itself
 * after 8 s, so it can never hide an error. Taps always pass through it.
 * Reduced motion: no hello, no nodding, a plain fade as soon as the app is ready.
 *
 * Only a real page load gets it: arriving in the app from the landing page by a
 * link (the app is already running) never shows the curtain.
 */
const noop = () => () => {};
/** How long the hello takes, from the start of the page load (launch.css). */
const INTRO_MS = 900;
const reducedMotion = () =>
  document.documentElement.getAttribute("data-motion") === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LaunchCurtain() {
  // true while React takes over the page's own HTML (a real load), false on a client-side arrival
  const hydrating = useSyncExternalStore(noop, () => false, () => true);
  const [show] = useState(hydrating);
  useEffect(() => {
    const root = document.documentElement;
    const hello = () => root.setAttribute("data-launch-hello", "");
    // The hello starts when the curtain is first painted, not when the script runs.
    const painted = performance.getEntriesByType("paint").find((e) => e.name === "first-contentful-paint")?.startTime
      ?? performance.now(); // not painted yet: it is about to be
    const wait = show && !reducedMotion() ? Math.max(0, painted + INTRO_MS - performance.now()) : 0;
    const t = setTimeout(hello, wait);
    return () => clearTimeout(t);
  }, [show]);
  if (!show) return null;
  return (
    <div className="launch" aria-hidden="true">
      <svg className="launch-mark" viewBox="0 0 1024 1024" width="104" height="104">
        <defs>
          <linearGradient id="launch-g" x1="0" y1="0" x2="1" y2="0.35">
            <stop offset="0" stopColor="#A98BF7" />
            <stop offset="0.5" stopColor="#E59BE0" />
            <stop offset="1" stopColor="#FFB38C" />
          </linearGradient>
        </defs>
        <rect width="1024" height="1024" rx="230" fill="#3F2766" />
        <g transform="translate(174.1 235.5) scale(5.6320)">
          <path className="launch-smile" d="M18 46 C20 72 30 84 42 82 C52 80 56 70 60 58 C64 70 68 80 78 82 C90 84 100 72 102 46" fill="none" stroke="url(#launch-g)" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
          <circle className="launch-dot" cx="38" cy="20" r="13.5" fill="#B48FF4" />
          <circle className="launch-dot launch-dot-2" cx="82" cy="20" r="13.5" fill="#F9A3A8" />
        </g>
      </svg>
    </div>
  );
}
