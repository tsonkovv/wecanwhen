"use client";
import { useAppState } from "@/lib/store";
import { isShowing } from "@/lib/onScreen";
import "./tips.css";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { pickTip, type TipDef } from "@/lib/domain/tips";
import { TIPS } from "@/lib/tipContent";
import { getTips, onTipDone, tipShown, touchScreen } from "@/lib/tips";
import { activeLang, useI18n } from "@/lib/i18n";
import { momentFeel } from "@/lib/moments";
import { consentHeld } from "@/lib/posthog";
import { MomentMark } from "@/components/ui/MomentMark";
import { TipDemo } from "./TipDemo";

/** How often the runner looks for a tip's target. Cheap: one querySelectorAll per waiting tip. */
const LOOK_MS = 700;
/** The person must have paused this long: a tip never lands mid-tap or mid-scroll. */
const IDLE_MS = 1500;
/** The tab bar covers the bottom of the screen. */
const BOTTOM_SAFE = 96;
const GAP = 12;
const EDGE = 12;
/** How long "That's it" stays after the person did the thing. */
const DONE_MS = 1900;
/** A big target (a whole calendar) gets no ring: the card's caret is enough. */
const RING_MAX_H = 160;

type Box = { x: number; y: number; w: number; h: number };

function firstOnScreen(selector: string): HTMLElement | null {
  let list: NodeListOf<HTMLElement>;
  try { list = document.querySelectorAll<HTMLElement>(selector); } catch { return null; }
  for (const el of list) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.top >= 56 && r.bottom <= innerHeight - BOTTOM_SAFE && getComputedStyle(el).visibility !== "hidden") return el;
  }
  return null;
}

/** Something else is talking to the person right now: the tour, a menu, the hold spotlight, the analytics question (WCW-243). */
const busy = () => isShowing(".guide, [role=menu], .item-spotlight, .notify-ask, .consent-card");

/**
 * Shows each hidden feature's tip once, the first time the feature is on screen
 * (WCW-106). A small card beside the thing, never over it, never modal: the page
 * stays usable and the tip says how to use what's right there. When the person
 * does it, the card says so with the "done" moment and leaves. One tip at a
 * time, at most one every 90 seconds. Replay and the switch live at /app/tips.
 */
export function Tips() {
  const path = usePathname() ?? "";
  const [tip, setTip] = useState<{ def: TipDef; el: HTMLElement } | null>(null);
  const lastInput = useRef(0);
  // One tap or scroll of their own first: a tip over a screen nobody has touched yet is one more thing setup
  // asks (WCW-252). Taps that set the app up, or answer the tour, are not that yet.
  const isSetUp = !!useAppState()?.profile.onboarded;
  const theirs = useRef(false);
  useEffect(() => { theirs.current = false; }, [isSetUp]);

  useEffect(() => {
    const mark = () => { lastInput.current = Date.now(); theirs.current ||= !busy(); };
    const opts = { capture: true, passive: true } as const;
    for (const t of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(t, mark, opts);
    return () => { for (const t of ["pointerdown", "keydown", "wheel", "touchmove"]) removeEventListener(t, mark, opts); };
  }, []);

  useEffect(() => {
    if (tip || path.startsWith("/app/tips")) return;
    const id = setInterval(() => {
      // Where a screen holds the analytics question back, somebody is in the middle of something: a tip waits too.
      // On the People tab it lay over "Sign in with email", the step to an invite (WCW-243).
      if (document.hidden || !theirs.current || Date.now() - lastInput.current < IDLE_MS || consentHeld() || busy()) return;
      // Paint opens on the month you're about to paint: no tip covers it until something is painted in this visit.
      if (path.startsWith("/app/paint") && !document.querySelector(".paint-grid[data-painted]")) return;
      const found = new Map<string, HTMLElement>();
      const def = pickTip(TIPS, getTips(), {
        path,
        touch: touchScreen(),
        english: activeLang() === "en",
        now: Date.now(),
        onScreen: (sel) => { const el = firstOnScreen(sel); if (el) found.set(sel, el); return !!el; },
      });
      const el = def && found.get(def.at);
      if (def && el) {
        tipShown(def.id);
        setTip({ def, el });
      }
    }, LOOK_MS);
    return () => clearInterval(id);
  }, [tip, path]);

  // A new page: a tip about the last one has nothing to point at.
  const [shownOn, setShownOn] = useState(path);
  if (shownOn !== path) {
    setShownOn(path);
    if (tip && !tip.el.isConnected) setTip(null);
  }

  const close = useCallback(() => setTip(null), []);
  if (!tip) return null;
  return <TipBubble key={tip.def.id} def={tip.def} target={tip.el} onClose={close} />;
}

function TipBubble({ def, target, onClose }: { def: TipDef; target: HTMLElement; onClose: () => void }) {
  const { tr } = useI18n();
  const ids = useId();
  const card = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [done, setDone] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [mouse] = useState(() => !touchScreen());
  // The ring marks a row or a button; it steps away once the finger moves the thing (a swipe).
  const startX = useRef<number | null>(null);
  const [moved, setMoved] = useState(false);

  const leave = useCallback(() => {
    setLeaving(true);
    setTimeout(onClose, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
  }, [onClose]);

  // The payoff: they did the thing while the tip was open. If what they did opened
  // something (the hold menu), the tip steps aside and says so once that closes.
  const [did, setDid] = useState(false);
  useEffect(() => onTipDone((id) => { if (id === def.id) setDid(true); }), [def.id]);
  useEffect(() => {
    if (!did || done) return;
    const t = setInterval(() => {
      if (busy()) return;
      clearInterval(t);
      setDone(true);
      momentFeel("done");
    }, 120);
    return () => clearInterval(t);
  }, [did, done]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(leave, DONE_MS);
    return () => clearTimeout(t);
  }, [done, leave]);

  // Follow the target (pages scroll and animate); leave when it goes.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (!target.isConnected) { onClose(); return; }
      const r = target.getBoundingClientRect();
      const b = { x: r.left, y: r.top, w: r.width, h: r.height };
      startX.current ??= r.left;
      if (Math.abs(r.left - startX.current) > 4) setMoved(true);
      setBox((p) => (p && Math.abs(p.x - b.x) < 0.5 && Math.abs(p.y - b.y) < 0.5 && Math.abs(p.w - b.w) < 0.5 && Math.abs(p.h - b.h) < 0.5 ? p : b));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [target, onClose]);

  useLayoutEffect(() => {
    const el = card.current;
    if (el) setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
  }, [done, box?.w]);

  useEffect(() => {
    // Escape dismisses the tip, unless it's closing the menu they just opened by trying it.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !did) leave(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [leave, did]);

  // Beside the target: below if it fits above the tab bar, otherwise above. Never over it.
  let style: React.CSSProperties = { visibility: "hidden" };
  let caret: { x: number; up: boolean } | null = null;
  if (box && size.w) {
    const vw = innerWidth;
    const vh = innerHeight;
    const below = box.y + box.h + GAP + size.h <= vh - BOTTOM_SAFE || box.y - GAP - size.h < EDGE;
    const top = below ? box.y + box.h + GAP : box.y - GAP - size.h;
    const left = Math.min(Math.max(box.x + box.w / 2 - size.w / 2, EDGE), vw - size.w - EDGE);
    style = { top, left };
    caret = { x: Math.min(Math.max(box.x + box.w / 2 - left, 22), size.w - 22), up: below };
  }

  const body = mouse && def.bodyMouse ? def.bodyMouse : def.body;
  return (
    <>
      {box && !did && !moved && box.h < RING_MAX_H && <span className="tip-ring" aria-hidden style={{ transform: `translate(${box.x - 4}px, ${box.y - 4}px)`, width: box.w + 8, height: box.h + 8 }} data-leaving={leaving ? "" : undefined} />}
      <div
        ref={card}
        className="tip-card"
        role="status"
        aria-labelledby={`${ids}-t`}
        style={style}
        data-done={done ? "" : undefined}
        data-away={did && !done ? "" : undefined}
        data-leaving={leaving ? "" : undefined}
      >
        {caret && <span className={`tip-caret ${caret.up ? "is-up" : "is-down"}`} style={{ left: caret.x }} aria-hidden />}
        <div className="tip-art" aria-hidden>
          {done ? <MomentMark kind="done" /> : def.demo ? <TipDemo kind={def.demo} /> : null}
        </div>
        <div className="tip-words">
          <Text weight="semibold" id={`${ids}-t`}>{done ? tr(def.done) : tr(def.title)}</Text>
          {!done && <Text type="supporting" color="secondary" textWrap="pretty">{tr(body)}</Text>}
        </div>
        {!done && <Button variant="ghost" label={tr("Got it")} onClick={leave} />}
      </div>
    </>
  );
}
