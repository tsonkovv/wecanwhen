"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { tr } from "@/lib/i18n";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

/**
 * The saved thing a form changes (WCW-268). Deleted elsewhere while the form is open, it stays the form of that thing:
 * it doesn't turn into one for a new thing, and `isGone` tells `Form` to refuse.
 */
export function useEditing<T>(saved: T | undefined): { editing: T | undefined; isGone: boolean } {
  const [opened] = useState(saved);
  return { editing: saved ?? opened, isGone: !saved && !!opened };
}

/**
 * A field of a form that can change something saved (WCW-268). Until it is touched here it is what stands now, also when
 * somebody changes that meanwhile: what the form shows is what gets saved, and nobody's change is taken back unseen.
 */
export function useField<T>(now: T): [T, (v: T) => void] {
  const [touched, setTouched] = useState<{ to: T }>();
  return [touched ? touched.to : now, (to) => setTouched({ to })];
}

/** The frame every Add form sits in: its fields, then one wide button that says what happens. */
export function Form({ onSubmit, children, submit, also, isPinned = false, isGone = false }: {
  onSubmit: () => void;
  children: ReactNode;
  submit: string;
  /** The same and one step more, as a second button under it: add the cost and send its receipt (WCW-244). */
  also?: { label: string; icon: ReactNode; onSubmit: () => void };
  /** The button stays in view while the fields above it scroll, also over an open keyboard. */
  isPinned?: boolean;
  /** Somebody deleted what this form changes (`useEditing`): saving says so and does nothing. */
  isGone?: boolean;
}) {
  const [refused, setRefused] = useState(false);
  const form = useRef<HTMLFormElement>(null), pinned = useRef<HTMLElement>(null), end = useRef<HTMLSpanElement>(null);
  // Fields run under the button only while the form's end is below the fold; only then does it need a ground of its own.
  useEffect(() => {
    if (!isPinned || !end.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => pinned.current?.toggleAttribute("data-over", !e.isIntersecting));
    o.observe(end.current);
    return () => o.disconnect();
  }, [isPinned]);
  const send = (save: () => void) => {
    if (isGone) setRefused(true); else save();
    // Refused (a field or a message now says why): three short knocks, felt before it's read, and the
    // reason comes into view: on a phone the button can be a screen away from it, or push it off the edge.
    requestAnimationFrame(() => {
      const why = form.current?.querySelector('[aria-invalid="true"], [role="alert"]');
      if (!why) return;
      haptic("error");
      why.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    });
  };
  return (
    <form ref={form} noValidate onSubmit={(e) => { e.preventDefault(); send(onSubmit); }}>
      <VStack gap={4}>
        {children}
        {refused && isGone && <div role="alert"><Banner status="error" title={tr("Not saved")} description={tr("Somebody deleted it meanwhile.")} /></div>}
        <VStack gap={2} ref={pinned} className={isPinned ? "form-pinned" : undefined}>
          <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
          {also && <Button variant="secondary" size="lg" label={also.label} icon={also.icon} width="100%" onClick={() => send(also.onSubmit)} />}
        </VStack>
      </VStack>
      {isPinned && <span ref={end} className="form-end" aria-hidden="true" />}
    </form>
  );
}
