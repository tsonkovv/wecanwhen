"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import "./install-demo.css";

/** Words the demo shows; the app passes tr(), the website its t(). */
export interface InstallDemoText {
  /** The three Safari steps, in order. */
  steps: [string, string, string];
  addToHome: string;
  add: string;
  webApp: string;
  /** Under the last frame: the app has landed on the Home Screen. */
  landed: string;
  again: string;
  /** "Step {n}" with n filled in by the caller's translator. */
  stepLabel: (n: number) => string;
  /** Label of the drawing itself (a button: a tap shows the next step). */
  stage: string;
  /** Name of the steps list read by screen readers ("How to add it"). */
  list: string;
}

/** One frame per step plus the payoff; the finger taps at TAP of each frame. */
const FRAME_MS = 2600;
const LAST = 3;

const reducedMotion = () =>
  typeof window !== "undefined" &&
  (matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced");

/**
 * Home Screen install, played (WCW-131, Plamen 2026-12-16 "interactive creative
 * tutorial in the same style"): a small drawn iPhone where a finger taps Share,
 * then Add to Home Screen, then Add, and WeCanWhen pops onto the Home Screen.
 * Each step's number turns into a tick as it is done. It plays once when it comes
 * into view; a tap on the drawing shows the next step, a tap on a number jumps
 * there (and that step then repeats until the next tap). Reduced motion: no
 * playing, each frame is a still picture with the finger on the button.
 * No library, CSS-led motion (install-demo.css); used on the website and in the app.
 */
export function InstallDemo({ text, autoPlay = true }: { text: InstallDemoText; autoPlay?: boolean }) {
  const [frame, setFrame] = useState(0);
  const [manual, setManual] = useState(false);
  const [playing, setPlaying] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // Start when it is on screen (never blank before: frame 0 is a finished picture).
  useEffect(() => {
    if (!autoPlay || reducedMotion()) return;
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") { setPlaying(true); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { setPlaying(true); io.disconnect(); }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [autoPlay]);

  useEffect(() => {
    if (!playing || manual || frame >= LAST) return;
    const t = setTimeout(() => setFrame((f) => Math.min(f + 1, LAST)), FRAME_MS);
    return () => clearTimeout(t);
  }, [playing, manual, frame]);

  const next = useCallback(() => {
    setFrame((f) => (f >= LAST ? 0 : f + 1));
  }, []);
  const jump = (n: number) => { setManual(true); setFrame(n); };
  const again = () => { setManual(false); setPlaying(!reducedMotion()); setFrame(0); };

  const caption = frame < LAST ? text.steps[frame] : text.landed;
  return (
    <div ref={root} className="idm" data-frame={frame} data-manual={manual ? "" : undefined} data-play={playing ? "" : undefined}>
      <button type="button" className="idm-phone" onClick={next} aria-label={text.stage}>
        <span className="idm-screen" aria-hidden>
          <span className="idm-page"><i className="idm-logo" /><i /><i /><i className="is-short" /></span>
          <span className="idm-bar">
            <span className="idm-btn">⋯</span>
            <span className="idm-url">wecanwhen.app</span>
            <span className="idm-btn idm-share" data-hot={frame === 0 ? "" : undefined}>
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" /></svg>
            </span>
          </span>
          <span className="idm-sheet idm-share-sheet">
            <i className="idm-grab" />
            <span className="idm-row is-faint" />
            <span className="idm-row is-faint" />
            <span className="idm-row idm-addrow" data-hot={frame === 1 ? "" : undefined}>
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
              <b>{text.addToHome}</b>
            </span>
            <span className="idm-row is-faint" />
          </span>
          <span className="idm-sheet idm-add-sheet">
            <span className="idm-add-top"><i className="idm-faintpill" /><b className="idm-add" data-hot={frame === 2 ? "" : undefined}>{text.add}</b></span>
            <span className="idm-add-app"><img src="/icons/icon-192.png" alt="" width={26} height={26} /><b>WeCanWhen</b></span>
            <span className="idm-toggle"><span>{text.webApp}</span><i /></span>
          </span>
          <span className="idm-home">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => <i key={n} />)}
            <span className="idm-home-app"><img src="/icons/icon-192.png" alt="" width={30} height={30} /><small>WeCanWhen</small></span>
          </span>
          {frame < LAST && <span key={`f${frame}-${manual}`} className="idm-finger"><i /></span>}
        </span>
      </button>
      <ol className="idm-sr" aria-label={text.list}>{text.steps.map((l) => <li key={l}>{l}</li>)}</ol>
      <p className="idm-caption" aria-hidden>{caption}</p>
      <div className="idm-steps">
        {[0, 1, 2].map((n) => (
          <button
            key={n}
            type="button"
            className="idm-step"
            aria-label={text.stepLabel(n + 1)}
            aria-current={frame === n ? "step" : undefined}
            data-done={frame > n ? "" : undefined}
            onClick={() => jump(n)}
          >
            {frame > n
              ? <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              : n + 1}
          </button>
        ))}
        {frame === LAST && <button type="button" className="idm-again" onClick={again}>{text.again}</button>}
      </div>
    </div>
  );
}
