"use client";
/**
 * "While you were away" for one list (WCW-078, founder idea 2026-12-15). On open,
 * the rows someone else changed since this device last looked replay one by one:
 * a bought item ticks where it was, then glides down into the basket; a new one
 * slides in; a removed one collapses. The rest of the list holds still, so the
 * eye goes straight to the news. At most MAX_STEPS play (the rest land together);
 * it waits until the list's summary line is on screen (no show below the fold),
 * a tap or key skips to the end (scrolling doesn't); Reduce Motion shows the end state at once
 * with the same one-line summary. Afterwards the list is "seen".
 *
 * Rows animate through Astryx's List `animatedLayout` (pass `animatedLayout`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGlide } from "@/components/ui/Glide";
import { diffSeen, MAX_STEPS, summary, type Change, type ReplayItem, type ReplayVerb, type Seen } from "@/lib/domain/replay";
import { getSeen, setSeen } from "@/lib/seenLists";
import { wireReplay } from "@/lib/replay";
import { prefersReducedMotion } from "@/lib/prefs";
import { drawn, sitsDone, useHeldRows } from "@/lib/ticking";

/** A row ticks in place for this long before it moves. */
const MARK_MS = 420;
/** Then it glides to its new place: Astryx's medium band, plus a beat. */
const MOVE_MS = 520;
/** The list is on screen and still for a moment before the first change. */
const LEAD_MS = 450;

type Verbs = { done: ReplayVerb; added: ReplayVerb; undone: ReplayVerb; removed: ReplayVerb };
type Run = { seen: Seen; changes: Change[] };

export function useListReplay<T extends ReplayItem>(key: string, items: T[], make: (ghost: ReplayItem) => T, verbs: Verbs, order?: (a: T, b: T) => number) {
  // The snapshot is read once per visit (no side effects here: StrictMode may run it twice).
  const [run] = useState<Run | null>(() => {
    const seen = getSeen(key);
    const changes = diffSeen(seen, items);
    return seen && changes.length ? { seen, changes } : null;
  });
  const total = run?.changes.length ?? 0;
  // Reduce Motion: straight to the end state (the summary line still says what changed).
  const [step, setStep] = useState(() => (run && prefersReducedMotion() ? run.changes.length : 0));
  const [marking, setMarking] = useState(false);
  const playing = run != null && step < total;

  const animatedLayout = useGlide();
  // A row you tick yourself waits a beat in its place before it glides (WCW-219).
  const waiting = useHeldRows();

  useEffect(() => { wireReplay(); }, []);

  // Plays only once its summary line is on screen: nothing happens below the fold.
  const [inView, setInView] = useState(false);
  const observer = useRef<IntersectionObserver | null>(null);
  const lineRef = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setInView(true); return; }
    observer.current = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setInView(true); observer.current?.disconnect(); } }, { rootMargin: "0px 0px -15% 0px" });
    observer.current.observe(el);
  }, []);

  // The clock: each change takes its new look in place (mark), then glides to its
  // new place (move); the next waits until the glide has settled.
  useEffect(() => {
    if (!playing || !inView) return;
    const t = marking
      ? setTimeout(() => { setMarking(false); setStep((n) => (n + 1 >= MAX_STEPS ? total : n + 1)); }, MARK_MS)
      : setTimeout(() => setMarking(true), step === 0 ? LEAD_MS : MOVE_MS);
    return () => clearTimeout(t);
  }, [playing, inView, step, marking, total]);

  // A tap or a key skips to the end: the person is ahead of the show. Scrolling
  // to the list is not a tap (no click), so it doesn't skip.
  useEffect(() => {
    if (!playing) return;
    const skip = () => { setMarking(false); setStep(total); };
    window.addEventListener("click", skip, { capture: true, once: true });
    window.addEventListener("keydown", skip, { capture: true, once: true });
    return () => { window.removeEventListener("click", skip, { capture: true }); window.removeEventListener("keydown", skip, { capture: true }); };
  }, [playing, total]);

  // Seen: once the replay is over, and whenever the list changes while it's open.
  const latest = useRef(items);
  useEffect(() => { latest.current = items; }, [items]);
  useEffect(() => { if (!playing) setSeen(key, items); }, [key, items, playing]);
  useEffect(() => () => setSeen(key, latest.current), [key]);

  /** The rows to draw right now, split by where they sit (open list or done section). */
  const sections = useMemo(() => {
    const open: T[] = [], done: T[] = [];
    if (!run || !playing) {
      const rows = drawn(items, waiting);
      // A chore's next turn is already set while it waits: in order by its old day, it stays put.
      if (order && waiting.size) rows.sort(order);
      for (const x of rows) (sitsDone(x, waiting) ? done : open).push(x);
      return { open, done };
    }
    const at = new Map(run.changes.map((c, i) => [c.id, i]));
    const place = (x: T, sitsDone: boolean) => (sitsDone ? done : open).push(x);
    for (const x of items) {
      const i = at.get(x.id);
      if (i === undefined || i < step) { place(x, x.done); continue; }
      const c = run.changes[i];
      if (c.kind === "added") continue; // not here yet
      const was = run.seen[x.id]?.[0] === 1;
      // Its turn: it takes its new look where it was, then moves.
      if (i === step && marking) place(x, was);
      else place({ ...x, done: was }, was);
    }
    for (const c of run.changes) {
      const i = at.get(c.id)!;
      if (c.kind !== "removed" || i < step) continue;
      const was = run.seen[c.id]?.[0] === 1;
      place(make({ id: c.id, title: c.title, done: was }), was);
    }
    return { open, done };
  }, [items, run, playing, step, marking, make, waiting, order]);

  const line = run ? summary(run.changes, verbs) : "";
  /** The row whose turn it is, to draw attention to it. */
  const current = playing ? run!.changes[step]?.id : undefined;
  return { ...sections, animatedLayout, line, lineRef, playing, current };
}
