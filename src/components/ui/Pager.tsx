"use client";
/**
 * Pages you turn sideways: the week in the calendar, the week of squares in Find time (WCW-219).
 *
 * The page follows the finger, with the next one already beside it, and is carried home at the
 * speed it was let go; past the last page it gives a little and comes back. An arrow (or "Back
 * to today") turns it the same way, so both read as one strip. Any turn can be caught again
 * while it is still moving.
 *
 * Only the page you are on is real. The one leaving or peeking in is a picture of it: inert,
 * hidden from screen readers, and there only while something moves. Reduced motion: the page
 * simply changes, by arrow or by swipe.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { prefersReducedMotion } from "@/lib/prefs";
import { resist, springHome, springMs } from "@/lib/spring";

type Props = {
  /** The page to show. Ids sort in page order (an ISO day does). */
  id: string;
  /** What draws a page. `live` is false for the picture beside it. */
  children: (id: string, live: boolean) => ReactNode;
  /** The pages either side, for a swipe; leave out where there is none (or no swiping). */
  before?: string | null;
  after?: string | null;
  onSwipe?: (to: 1 | -1) => void;
};

/** The space between two pages while they move, in px (pager.css). */
const GAP = 24;
/** A finger has to mean it: this far sideways before the page comes along. */
const SLOP = 8;

type Drag = { pointer: number; x0: number; y0: number; from: number; on: boolean; at: number; trail: { x: number; t: number }[] };

export function Pager({ id, children, before = null, after = null, onSwipe }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const moving = useRef<Animation | null>(null);
  const drag = useRef<Drag | null>(null);
  /** Where a swipe let go, for the turn it starts. */
  const letGo = useRef<{ x: number; v: number } | null>(null);
  const [beside, setBeside] = useState<{ before: string | null; after: string | null } | null>(null);
  const [turn, setTurn] = useState<{ id: string; to: 1 | -1 | 0 }>({ id, to: 0 });
  // Drawn with the new page, so the first frame of a turn already has the old one beside it.
  if (turn.id !== id) {
    const to = id > turn.id ? 1 : -1;
    setTurn({ id, to });
    setBeside({ before: to === 1 ? turn.id : before, after: to === -1 ? turn.id : after });
  }

  const width = () => (strip.current?.offsetWidth ?? 0) + GAP;
  const where = () => (strip.current ? new DOMMatrixReadOnly(getComputedStyle(strip.current).transform).m41 : 0);
  const put = (x: number) => { if (strip.current) strip.current.style.transform = x ? `translateX(${x}px)` : ""; };

  /** Carries the strip from `x` to its place. */
  const settle = (x: number, v = 0) => {
    const el = strip.current;
    if (!el) return;
    moving.current?.cancel();
    put(0);
    if (!x || prefersReducedMotion() || typeof el.animate !== "function") { setBeside(null); return; }
    const path = springHome(x, v);
    const a = el.animate(path.map((p) => ({ transform: `translateX(${p}px)` })), { duration: springMs(path) });
    moving.current = a;
    a.onfinish = () => { if (moving.current === a) { moving.current = null; setBeside(null); } };
  };

  const settled = useRef(settle);
  useLayoutEffect(() => { settled.current = settle; });
  useLayoutEffect(() => {
    if (!turn.to) return;
    const from = letGo.current;
    letGo.current = null;
    // A turn while the last one is still on its way starts from where the strip is.
    settled.current(from ? from.x : (moving.current ? where() : 0) + turn.to * width(), from?.v);
  }, [turn]);
  useEffect(() => () => moving.current?.cancel(), []);

  const down = (e: PointerEvent) => {
    if (!onSwipe || e.pointerType === "mouse" || !e.isPrimary) return;
    drag.current = { pointer: e.pointerId, x0: e.clientX, y0: e.clientY, from: 0, on: false, at: 0, trail: [] };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    const dx = e.clientX - d.x0;
    if (!d.on) {
      if (Math.abs(dx) < SLOP || Math.abs(dx) < Math.abs(e.clientY - d.y0)) return;
      d.on = true;
      d.x0 += Math.sign(dx) * SLOP; // it starts moving from here, not with a jump
      if (!prefersReducedMotion()) {
        d.from = moving.current ? where() : 0;
        moving.current?.cancel();
        moving.current = null;
        setBeside({ before, after });
      }
      e.currentTarget.setPointerCapture(d.pointer);
    }
    const x = d.from + e.clientX - d.x0;
    d.at = (x > 0 && !before) || (x < 0 && !after) ? resist(x, width()) : x;
    d.trail = [...d.trail.slice(-5), { x: e.clientX, t: e.timeStamp }];
    if (!prefersReducedMotion()) put(d.at);
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointer) return;
    drag.current = null;
    if (!d.on) return;
    const recent = d.trail.filter((p) => e.timeStamp - p.t < 90);
    const v = recent.length > 1 ? (recent[recent.length - 1].x - recent[0].x) / Math.max(1, recent[recent.length - 1].t - recent[0].t) : 0;
    const to = d.at < 0 ? 1 : -1;
    // Far enough, or thrown; not when it was pulled back at the end.
    const thrown = Math.abs(v) > 0.3 && Math.sign(v) === Math.sign(d.at);
    const returned = Math.abs(v) > 0.3 && Math.sign(v) !== Math.sign(d.at);
    const there = to === 1 ? after : before;
    if (e.type !== "pointercancel" && there && (thrown || (Math.abs(d.at) > 50 && !returned))) {
      letGo.current = { x: d.at + to * width(), v };
      onSwipe?.(to);
    } else settle(d.at, v);
  };

  return (
    <div className="pager" data-swipe={onSwipe ? "" : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={strip} className="pager-strip">
        <div>{children(id, true)}</div>
        {beside?.before && <div className="pager-beside" data-side="before" aria-hidden inert>{children(beside.before, false)}</div>}
        {beside?.after && <div className="pager-beside" data-side="after" aria-hidden inert>{children(beside.after, false)}</div>}
      </div>
    </div>
  );
}
