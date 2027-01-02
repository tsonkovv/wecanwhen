"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

/** The frame every Add form sits in: its fields, then one wide button that says what happens. */
export function Form({ onSubmit, children, submit, also, isPinned = false }: {
  onSubmit: () => void;
  children: ReactNode;
  submit: string;
  /** The same and one step more, as a second button under it: add the cost and send its receipt (WCW-244). */
  also?: { label: string; icon: ReactNode; onSubmit: () => void };
  /** The button stays in view while the fields above it scroll, also over an open keyboard. */
  isPinned?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null), pinned = useRef<HTMLElement>(null), end = useRef<HTMLSpanElement>(null);
  // Fields run under the button only while the form's end is below the fold; only then does it need a ground of its own.
  useEffect(() => {
    if (!isPinned || !end.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => pinned.current?.toggleAttribute("data-over", !e.isIntersecting));
    o.observe(end.current);
    return () => o.disconnect();
  }, [isPinned]);
  const send = (save: () => void) => {
    save();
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
        <VStack gap={2} ref={pinned} className={isPinned ? "form-pinned" : undefined}>
          <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
          {also && <Button variant="secondary" size="lg" label={also.label} icon={also.icon} width="100%" onClick={() => send(also.onSubmit)} />}
        </VStack>
      </VStack>
      {isPinned && <span ref={end} className="form-end" aria-hidden="true" />}
    </form>
  );
}
