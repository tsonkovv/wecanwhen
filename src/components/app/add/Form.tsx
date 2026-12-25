"use client";
import { useRef, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

/** The frame every Add form sits in: its fields, then one wide button that says what happens. */
export function Form({ onSubmit, children, submit, also }: {
  onSubmit: () => void;
  children: ReactNode;
  submit: string;
  /** The same and one step more, as a second button under it: add the cost and send its receipt (WCW-244). */
  also?: { label: string; icon: ReactNode; onSubmit: () => void };
}) {
  const form = useRef<HTMLFormElement>(null);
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
        <VStack gap={2}>
          <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
          {also && <Button variant="secondary" size="lg" label={also.label} icon={also.icon} width="100%" onClick={() => send(also.onSubmit)} />}
        </VStack>
      </VStack>
    </form>
  );
}
