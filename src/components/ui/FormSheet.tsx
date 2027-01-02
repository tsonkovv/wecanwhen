"use client";
/**
 * A bottom sheet that holds a form and closes like a native iOS sheet (WCW-067).
 *
 * Astryx's purpose="form" blocks swipe and scrim dismissal outright, so an
 * untouched form fought the finger: it rubber-banded and sprang back, which
 * felt broken. Like UIKit's `isModalInPresentation`, this sheet only guards once
 * something has been typed or picked: until then it swipes away (and closes on a
 * scrim tap) like any info sheet, with Astryx's own interruptible drag, velocity
 * projection and settle. After the first edit it switches to purpose="form", so
 * entered data is never lost to a stray swipe; Back, Close, Escape and saving
 * still close it. Every opening starts unguarded again, unless it goes on with the same form (`resumes`).
 */
import { useEffect, useState } from "react";
import { haptic } from "@/lib/prefs";
import { BottomSheet, type SheetProps } from "./Sheet";
import { dismissToasts } from "./toast";

type Props = Omit<SheetProps, "purpose"> & {
  /** Something was typed or picked in it. */
  onEdited?: () => void;
};

export function FormSheet({ children, isOpen, onOpenChange, onEdited, ...rest }: Props) {
  const [edited, setEdited] = useState(false);
  // Reset while rendering (not in an effect), so a reopened sheet is swipeable from its first frame.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen && !rest.resumes) setEdited(false);
  }
  // A toast from before (say, "Poll added") would sit over this form's last fields (WCW-069).
  useEffect(() => { if (isOpen) dismissToasts(); }, [isOpen]);
  const mark = () => { if (!edited) { setEdited(true); onEdited?.(); } };
  // A soft tick when the sheet is let go (swipe, scrim, Escape), as the sheet leaves (WCW-075).
  const onChange = (open: boolean) => { if (!open) haptic("soft"); onOpenChange(open); };
  return (
    <BottomSheet {...rest} onOpenChange={onChange} isOpen={isOpen} purpose={edited ? "form" : "info"}>
      {/* display: contents adds no box; it only hears input and change events bubbling up from the form. */}
      <div style={{ display: "contents" }} onInput={mark} onChange={mark}>
        {children}
      </div>
    </BottomSheet>
  );
}
