"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import type { GuideStep } from "@/lib/domain/guide";
import { InstallCoach, InstallPointer } from "./InstallCoach";
import { canPromptInstall, promptInstall } from "@/lib/installPrompt";
import { browserHere } from "@/lib/installAha";
import { useI18n } from "@/lib/i18n";
import "./guide.css";

type Box = { x: number; y: number; w: number; h: number };
const PAD = 6;
const GAP = 14;
const EDGE = 12;
/** How long a step waits for its target to appear (after opening its page) before centring. */
const WAIT_MS = 1500;

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
};
const findTarget = (name: string) => [...document.querySelectorAll(`[data-tour="${name}"]`)].find(visible) ?? null;
const same = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

/**
 * Spotlight walkthrough (WCW-034). The page dims, a rounded window opens over
 * the thing being explained and glides to the next one (the same spring as the
 * tab pill), and a card rises in beside it. Centred cards have no window. Skip,
 * Escape and the arrow keys work on every step; focus stays inside and goes back
 * where it was afterwards. Reduced motion: everything just appears.
 */
export function Spotlight({ steps, label, onClose, onNotify }: { steps: GuideStep[]; label: string; onClose: (finished: boolean) => void; onNotify?: () => Promise<boolean> }) {
  const { tr } = useI18n();
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [readyAt, setReadyAt] = useState(-1);
  const [card, setCard] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ w: 0, h: 0 });
  const cardRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const path = usePathname();
  const ids = useId();
  const step = steps[i];
  const ready = readyAt === i;
  const last = i === steps.length - 1;

  const next = useCallback(() => (last ? onClose(true) : setI((n) => n + 1)), [last, onClose]);
  // Install card (WCW-048): the browser's own prompt where there is one, the real steps elsewhere.
  const [canPrompt] = useState(canPromptInstall);
  const [browser] = useState(browserHere);
  const install = useCallback(async () => {
    await promptInstall().catch(() => false);
    if (last) onClose(true);
    else setI((n) => n + 1);
  }, [onClose, last]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);
  // Notifications card (WCW-059): the browser's own permission prompt, from this tap.
  const [asking, setAsking] = useState(false);
  const notify = useCallback(async () => {
    setAsking(true);
    const on = await onNotify?.().catch(() => false);
    setAsking(false);
    if (on && !last) setI((n) => n + 1);
    else onClose(!!on);
  }, [onNotify, onClose, last]);

  // Open the step's page if it lives elsewhere.
  useEffect(() => {
    if (step.route && path !== step.route) router.push(step.route);
  }, [step.route, path, router]);

  // Follow the target every frame while open: pages animate in, scroll and resize.
  useEffect(() => {
    let raf = 0;
    let scrolled = false;
    const start = performance.now();
    const tick = () => {
      setView((v) => (v.w === innerWidth && v.h === innerHeight ? v : { w: innerWidth, h: innerHeight }));
      const el = step.target ? findTarget(step.target) : null;
      if (el) {
        if (!scrolled) {
          scrolled = true;
          const r = el.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
        const r = el.getBoundingClientRect();
        const b = { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 };
        setBox((p) => (same(p, b) ? p : b));
        setReadyAt(i);
      } else {
        setBox(null);
        if (!step.target || performance.now() - start > WAIT_MS) setReadyAt(i);
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step.target, i]);

  useLayoutEffect(() => {
    const el = cardRef.current;
    if (el) setCard((c) => (c.w === el.offsetWidth && c.h === el.offsetHeight ? c : { w: el.offsetWidth, h: el.offsetHeight }));
  }, [i, ready, view.w]);

  // Focus: into the card on every step, back to where it was when the guide closes.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (ready) cardRef.current?.focus({ preventScroll: true });
  }, [i, ready]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); onClose(false); }
    else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); back(); }
    else if (e.key === "Tab") {
      const f = [...(cardRef.current?.querySelectorAll<HTMLElement>("button") ?? [])].filter((b) => !b.hasAttribute("disabled"));
      if (!f.length) return;
      const at = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && at <= 0) { e.preventDefault(); f.at(-1)!.focus(); }
      else if (!e.shiftKey && at === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };

  // Card beside the window: below it if it fits, otherwise above; centred without a target.
  const anchored = !!box && view.w > 0;
  let cardStyle: React.CSSProperties | undefined;
  let caret: { x: number; up: boolean } | null = null;
  if (anchored) {
    const below = box.y + box.h + GAP + card.h <= view.h - EDGE || box.y - GAP - card.h < EDGE;
    const top = below ? Math.min(box.y + box.h + GAP, view.h - card.h - EDGE) : box.y - GAP - card.h;
    const left = Math.min(Math.max(box.x + box.w / 2 - card.w / 2, EDGE), view.w - card.w - EDGE);
    cardStyle = { top: Math.max(EDGE, top), left };
    caret = { x: Math.min(Math.max(box.x + box.w / 2 - left, 22), card.w - 22), up: below };
  }
  const hole: React.CSSProperties = box
    ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }
    : { transform: `translate(${view.w / 2}px, ${view.h / 2}px)`, width: 0, height: 0 };

  return (
    <div className="guide" role="dialog" aria-modal="true" aria-label={label} aria-describedby={`${ids}-b`} onKeyDown={onKey}>
      <div className="guide-hole" data-on={box ? "" : undefined} style={hole} aria-hidden />
      {step.install && !canPrompt && browser === "ios-safari" && ready && <InstallPointer />}
      <div
        key={i}
        ref={cardRef}
        tabIndex={-1}
        className="guide-card"
        data-anchored={anchored ? "" : undefined}
        data-ready={ready ? "" : undefined}
        style={cardStyle}
        aria-labelledby={`${ids}-t`}
      >
        {caret && <span className={`guide-caret ${caret.up ? "is-up" : "is-down"}`} style={{ left: caret.x }} aria-hidden />}
        <div className="guide-body">
          <HStack justify="between" vAlign="center">
            <span className="guide-dots" aria-hidden>
              {steps.map((_, n) => <i key={n} data-on={n === i ? "" : undefined} data-done={n < i ? "" : undefined} />)}
            </span>
            <Text type="supporting" color="secondary" hasTabularNumbers>{tr("{n} of {total}", { n: i + 1, total: steps.length })}</Text>
          </HStack>
          <Heading level={2} id={`${ids}-t`}>{tr(step.title)}</Heading>
          <Text color="secondary" textWrap="pretty" id={`${ids}-b`}>{tr(step.body)}</Text>
          {step.install && !canPrompt && <InstallCoach browser={browser} />}
          <HStack gap={2} justify="between" vAlign="center" className="edge-start">
            {last && !step.install && !step.notify ? <span /> : <Button variant="ghost" label={step.install || step.notify ? tr("Not now") : tr("Skip")} onClick={() => (step.install && !last ? next() : onClose(step.install === true))} />}
            <HStack gap={2}>
              {i > 0 && !step.notify && !steps[i - 1]?.notify && <Button variant="secondary" label={tr("Back")} onClick={back} />}
              {step.notify
                ? <Button variant="primary" label={tr("Turn on")} onClick={notify} isLoading={asking} />
                : step.install && canPrompt
                ? <Button variant="primary" label={tr("Install")} onClick={install} />
                : <Button variant="primary" label={step.install ? tr("Got it") : last ? tr("Done") : i === 0 || steps[i - 1]?.install ? tr("Show me") : tr("Next")} onClick={next} />}
            </HStack>
          </HStack>
        </div>
      </div>
    </div>
  );
}
