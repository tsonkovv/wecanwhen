"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";

/** How long the tick stays: long enough to notice, gone before the next line is typed. */
const SHOWN_MS = 900;

/**
 * The + on a quick-add line (WCW-220). Each time something lands (`added` goes up) it is a tick for
 * a moment, right under the finger that added it, then a + again, ready for the next one.
 */
export function PlusTick({ added }: { added: number }) {
  const [on, setOn] = useState(false);
  const was = useRef(added);
  useEffect(() => {
    if (added === was.current) return;
    was.current = added;
    const show = requestAnimationFrame(() => setOn(true));
    const hide = window.setTimeout(() => setOn(false), SHOWN_MS);
    return () => { cancelAnimationFrame(show); window.clearTimeout(hide); setOn(false); };
  }, [added]);
  return (
    <span className="plus-tick" data-on={on || undefined} aria-hidden>
      <Icon name="plus" width="1em" height="1em" />
      <Icon name="check" width="1em" height="1em" />
    </span>
  );
}
