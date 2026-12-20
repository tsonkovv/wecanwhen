"use client";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";

/**
 * The first thing a Home Screen launch shows after iOS's own launch screen
 * (WCW-108). It is the same picture, in the same place (public/splash/,
 * scripts/splash-images.mjs): the app icon on the Paper canvas, light or dark
 * by the phone's setting. iOS hands over to it without a visible change, so
 * there is no blank gap while the app's script starts.
 *
 * Plain HTML and CSS (src/app/app/launch.css): it is in the page before any
 * script runs. Every cold start then plays a short hello (WCW-148), told like
 * a tiny story: the icon crouches, the two people in the mark leap out of it
 * leaning towards each other, land with a squash and a little burst of sparks,
 * the smile grins, a shine sweeps the icon and the name rises in word by word.
 * If the start takes longer, the two keep nodding: something is happening.
 *
 * The curtain lifts once AppGate has drawn the first real screen
 * (`data-app-ready` on <html>) and the hello has played (`data-launch-hello`,
 * set here INTRO_MS after the curtain's animation started, so a slow start waits
 * no longer at all). It leaves like a door: the icon zooms through the screen
 * towards you and the app is there behind it. If that never comes, it leaves
 * by itself after 8 s, so it can never hide an error. Taps always pass
 * through it. Reduced motion: no hello, a plain fade as soon as the app is ready.
 *
 * Only a real page load gets it: arriving in the app from the landing page by a
 * link (the app is already running) never shows the curtain.
 */
const noop = () => () => {};
/** How long the hello takes from the curtain's first paint (launch.css). */
const INTRO_MS = 1680; // Plamen 2026-12-17: 1050 felt too fast; every hello timing in launch.css is x1.6
/** Directions of the little burst when the two land, in degrees from straight up (none straight down, where the name is). */
const SPARKS = [-135, -90, -45, 0, 45, 90, 135];
const reducedMotion = () =>
  document.documentElement.getAttribute("data-motion") === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function LaunchCurtain() {
  // true while React takes over the page's own HTML (a real load), false on a client-side arrival
  const hydrating = useSyncExternalStore(noop, () => false, () => true);
  const [show] = useState(hydrating);
  useEffect(() => {
    const root = document.documentElement;
    const hello = () => root.setAttribute("data-launch-hello", "");
    if (!show || reducedMotion()) { hello(); return; }
    // The hello's clock is the curtain's own animation: it starts when the curtain
    // is first painted, which on a slow phone can be after this script runs.
    let t: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const anim = document.querySelector(".launch-mark")?.getAnimations?.()[0];
    const start = (at: number) => { if (!gone) t = setTimeout(hello, Math.max(0, at + INTRO_MS - performance.now())); };
    if (anim) anim.ready.then(() => start(typeof anim.startTime === "number" ? anim.startTime : performance.now()), () => start(performance.now()));
    else start(performance.now());
    return () => { gone = true; clearTimeout(t); };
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
          <linearGradient id="launch-shine-g" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fff" stopOpacity="0.22" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <clipPath id="launch-clip"><rect width="1024" height="1024" rx="230" /></clipPath>
        </defs>
        <rect width="1024" height="1024" rx="230" fill="#3F2766" />
        <g clipPath="url(#launch-clip)">
          <rect className="launch-shine" x="-420" y="-200" width="320" height="1424" fill="url(#launch-shine-g)" transform="rotate(18 512 512)" />
        </g>
        <g transform="translate(174.1 235.5) scale(5.6320)">
          <path className="launch-smile" d="M18 46 C20 72 30 84 42 82 C52 80 56 70 60 58 C64 70 68 80 78 82 C90 84 100 72 102 46" fill="none" stroke="url(#launch-g)" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
          <circle className="launch-dot" cx="38" cy="20" r="13.5" fill="#B48FF4" />
          <circle className="launch-dot launch-dot-2" cx="82" cy="20" r="13.5" fill="#F9A3A8" />
        </g>
      </svg>
      <div className="launch-sparks">
        {SPARKS.map((deg, i) => <i key={deg} style={{ "--a": `${deg}deg`, "--i": i } as CSSProperties} />)}
      </div>
      <div className="launch-word"><span>We</span><span>Can</span><span>When</span></div>
    </div>
  );
}
