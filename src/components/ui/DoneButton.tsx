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
import type { ComponentProps } from "react";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

type Props = ComponentProps<typeof Button> & { isDone?: boolean; doneLabel: string };

export function DoneButton({ isDone, doneLabel, label, isLoading, onClick, ...rest }: Props) {
  if (!isDone) return <Button {...rest} label={label} isLoading={isLoading} onClick={onClick} />;
  return (
    <Button {...rest} label={doneLabel} onClick={undefined}>
      <span className="done-morph">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" pathLength="1" /></svg>
        {doneLabel}
      </span>
    </Button>
  );
}

/** The beat a done button is held before moving on; felt as a success at the start. */
export function holdDone(): Promise<void> {
  haptic("success");
  return new Promise((r) => setTimeout(r, prefersReducedMotion() ? 250 : 600));
}
