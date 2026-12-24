"use client";
import type { FormEvent, ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/VStack";
import { haptic } from "@/lib/prefs";

/** The frame every Add form sits in: its fields, then one wide button that says what happens. */
export function Form({ onSubmit, children, submit }: { onSubmit: () => void; children: ReactNode; submit: string }) {
  return (
    <form
      noValidate
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const form = e.currentTarget;
        onSubmit();
        // Refused (a field now says what's missing): three short knocks, felt before it's read.
        requestAnimationFrame(() => { if (form.isConnected && form.querySelector('[aria-invalid="true"]')) haptic("error"); });
      }}
    >
      <VStack gap={4}>
        {children}
        <Button type="submit" variant="primary" size="lg" label={submit} width="100%" />
      </VStack>
    </form>
  );
}
