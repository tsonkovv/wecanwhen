"use client";
/**
 * A button that ends on what it did (T-060, Emilov's handoff item B): "Share with Home" keeps its
 * words while a ring goes round beside them, then the ring closes into a tick and the words turn
 * into "Shared" (WCW-255), held a beat before the next screen.
 * For something the person waited for (sharing a photo, turning on alerts), or that leaves nothing
 * else to see (a copied link; `icon`, no `isLoading`). Never on an instant local save: taps stay instant.
 *
 *   const [done, setDone] = useState(false);
 *   await save(); setDone(true); await holdDone(); next();
 */
import { Button } from "@astryxdesign/core/Button";
import { useLayoutEffect, useRef, type ComponentProps, type MouseEvent } from "react";
import { tr } from "@/lib/i18n";
import { DoneMark } from "./DoneMark";
import { MorphText } from "./MorphText";

export { holdDone } from "./DoneMark";

type Props = Omit<ComponentProps<typeof Button>, "children"> & { isDone?: boolean; doneLabel: string };

/** While it waits, and while it says so, a second tap does nothing. */
const stay = (e: MouseEvent) => e.preventDefault();

export function DoneButton({ isDone, doneLabel, label, isLoading, icon, onClick, ...rest }: Props) {
  const state = isDone ? "done" : isLoading ? "busy" : "idle";
  const words = isDone ? doneLabel : label;
  // Keep the width it had before ("Turn on alerts" → "Alerts on" must not shrink):
  // measured while idle, held as a min width from then on (design gate, PR 203).
  const wrap = useRef<HTMLSpanElement>(null);
  const width = useRef(0);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    if (state !== "idle") { if (width.current) el.style.setProperty("--done-w", `${width.current}px`); return; }
    el.style.removeProperty("--done-w");
    width.current = el.querySelector<HTMLElement>("button, a")?.offsetWidth ?? 0;
  });
  return (
    <span ref={wrap} className="done-wrap">
      <Button {...rest} label={words} icon={icon || state !== "idle" ? <DoneMark state={state} icon={icon} /> : undefined}
        aria-busy={state === "busy" || undefined} aria-disabled={state !== "idle" || undefined} onClick={state === "idle" ? onClick : stay}>
        <MorphText text={words} />
      </Button>
      {/* Said out loud too: a polite status that only fills in once there is something to say. */}
      <span className="sr-only" role="status">{isDone ? doneLabel : isLoading ? tr("Loading…") : ""}</span>
    </span>
  );
}
