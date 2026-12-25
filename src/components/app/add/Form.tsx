"use client";
import type { FormEvent, ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { haptic, prefersReducedMotion } from "@/lib/prefs";

/** The frame every Add form sits in: its fields, then one wide button that says what happens. */
export function Form({ onSubmit, children, submit }: { onSubmit: () => void; children: ReactNode; submit: string }) {
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget;
        onSubmit();
        // Refused (a field or a message now says why): three short knocks, felt before it's read, and the
        // reason comes into view: on a phone the button can be a screen away from it, or push it off the edge.
        requestAnimationFrame(() => {
          const why = form.isConnected && form.querySelector('[aria-invalid="true"], [role="alert"]');
          if (!why) return;
          haptic("error");
          why.scrollIntoView({ block: "center", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        });
      }}
    >
      <VStack gap={4}>
        {children}
        <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
      </VStack>
    </form>
  );
}
