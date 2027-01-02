"use client";
/**
 * Astryx's bottom sheet, keeping what is in it until it has left the screen (WCW-219).
 *
 * Our sheets hold content that belongs to the thing just tapped (`{whosEvent && <WhosIn …/>}`,
 * an Add form that is only built while its step is open). Astryx slides the sheet away, but it
 * draws whatever the caller passes at that moment, so closing emptied the sheet first: it
 * snapped to a thin strip and only then slid down. Here the last open content stays exactly as
 * it was through the exit, then goes, so a form is still thrown away with everything typed in it.
 *
 * While it leaves, the content takes no taps or keys (a second tap on Save can't save twice)
 * and lets go of the keyboard, which slides down together with the sheet. While it is open, rows
 * that come and go in it make room smoothly (Reflow).
 */
import { Component, useEffect, useState, type ReactNode } from "react";
import { BottomSheet as AstryxBottomSheet, type BottomSheetProps } from "@astryxdesign/core/BottomSheet";
import { Reflow } from "./Reflow";

/** Longer than the slowest exit; a sheet opened again before that draws its new content at once. */
export const LEAVING_MS = 900;

/** Draws its children, and stops taking new ones while `frozen`: what leaves the screen leaves as it was. */
export class Keep extends Component<{ frozen: boolean; children: ReactNode }> {
  shouldComponentUpdate(next: { frozen: boolean }) {
    return !next.frozen;
  }
  render() {
    return this.props.children;
  }
}

/** True from the moment something closes until it has had time to leave. */
export function useLeaving(isOpen: boolean, ms = LEAVING_MS): boolean {
  const [leaving, setLeaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(isOpen);
  // Set while rendering, not in an effect: the first frame of the exit already has to hold.
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    setLeaving(!isOpen);
  }
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(false), ms);
    return () => clearTimeout(t);
  }, [leaving, ms]);
  return leaving;
}

export type SheetProps = Extract<BottomSheetProps, { isOpen: boolean }> & {
  /** This opening goes on with what is in the sheet, which the caller went on drawing while it was closed (WCW-268). */
  resumes?: boolean;
};

export function BottomSheet({ children, isOpen, resumes = false, ...rest }: SheetProps) {
  const leaving = useLeaving(isOpen);
  // Any other opening starts afresh, also one so quick that the last content is still on its way out.
  const [opening, setOpening] = useState({ isOpen, n: 0 });
  if (opening.isOpen !== isOpen) setOpening({ isOpen, n: opening.n + (isOpen && !resumes ? 1 : 0) });
  return (
    <AstryxBottomSheet {...rest} isOpen={isOpen}>
      <Reflow isOpen={isOpen}>
        <Keep key={opening.n} frozen={leaving}>{children}</Keep>
      </Reflow>
    </AstryxBottomSheet>
  );
}
