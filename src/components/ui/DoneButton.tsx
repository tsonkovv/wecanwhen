"use client";
/**
 * A save that matters ends on the button (T-060, Emilov's handoff item B): it keeps
 * its width, shows the spinner, then the label turns into a short past tense with a
 * check that draws itself ("Shared ✓"), held a beat before the next screen.
 * Use only after an async step the person waited for (sharing a photo, turning on
 * alerts, verifying an email), never on an instant local save: taps stay instant.
 *
 *   const [done, setDone] = useState(false);
 *   await save(); setDone(true); await holdDone(); next();
 */
import { Button } from "@astryxdesign/core/Button";
import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

type Props = ComponentProps<typeof Button> & { isDone?: boolean; doneLabel: string };

export function DoneButton({ isDone, doneLabel, label, isLoading, onClick, ...rest }: Props) {
  // Keep the width it had before turning done ("Turn on alerts" → "Alerts on" must not
  // shrink): measured while not done, held as a min width once done (design gate, PR 203).
  const wrap = useRef<HTMLSpanElement>(null);
  const width = useRef(0);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    if (isDone) { if (width.current) el.style.setProperty("--done-w", `${width.current}px`); return; }
    el.style.removeProperty("--done-w");
    width.current = el.firstElementChild?.getBoundingClientRect().width ?? 0;
  });
  return (
    <span ref={wrap} className="done-wrap">
      {isDone ? (
        <Button {...rest} label={doneLabel} onClick={undefined}>
          <span className="done-morph">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>
            {doneLabel}
          </span>
        </Button>
      ) : (
        <Button {...rest} label={label} isLoading={isLoading} onClick={onClick} />
      )}
      {/* Said out loud too: a polite status that only fills in once it's done. */}
      <span className="sr-only" role="status">{isDone ? doneLabel : ""}</span>
    </span>
  );
}

/** The beat a done button is held before moving on; felt as a success at the start. */
export function holdDone(): Promise<void> {
  haptic("success");
  return new Promise((r) => setTimeout(r, prefersReducedMotion() ? 250 : 600));
}
