/**
 * Waiting, then done, in one drawing (WCW-255): a ring goes round while something is on its way,
 * closes when it is there, fills to a disc and draws its tick. The tick is cut out of the disc, so
 * it has the button's own colour on any button. With an `icon` it takes that icon's place, one
 * blurring into the other. Decorative: what happened is said in words beside it.
 */
import { useId, type ReactNode } from "react";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import "./done-button.css";

export type DoneState = "idle" | "busy" | "done";

export function DoneMark({ state, icon }: { state: DoneState; icon?: ReactNode }) {
  const id = useId();
  return (
    <span className="done-mark" data-state={state} aria-hidden>
      {icon && <span className="done-icon">{icon}</span>}
      <svg viewBox="0 0 24 24" width="1.25em" height="1.25em">
        <defs>
          <clipPath id={`${id}c`}><circle cx="12" cy="12" r="10" /></clipPath>
          <mask id={`${id}m`}><path d="M0 0h24v24H0z" fill="#fff" /><path className="dm-tick" d="M7.4 12.4l3.2 3.2 6-6.6" pathLength="1" /></mask>
        </defs>
        <g mask={`url(#${id}m)`} clipPath={`url(#${id}c)`}>
          <circle className="dm-track" cx="12" cy="12" r="10" />
          <circle className="dm-arc" cx="12" cy="12" r="10" pathLength="1" />
        </g>
      </svg>
    </span>
  );
}

/** The beat a done button is held before moving on; felt as a success at the start. */
export function holdDone(): Promise<void> {
  haptic("success");
  return new Promise((r) => setTimeout(r, prefersReducedMotion() ? 250 : 700));
}
