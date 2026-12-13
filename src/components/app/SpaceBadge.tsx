"use client";
import { ViewTransition } from "react";
import { accentFor } from "@/components/app/SpaceSwitcher";
import type { Space } from "@/lib/store";

/**
 * A space's letter badge. The same badge appears in the Spaces list and on the
 * space page; giving both the same name lets it travel from one to the other
 * (shared element transition), so you see which space you opened.
 */
export function SpaceBadge({ space, large = false }: { space: Pick<Space, "id" | "name" | "kind">; large?: boolean }) {
  return (
    <ViewTransition name={`space-badge-${space.id}`} share="morph" default="none">
      <span className={`dot${large ? " lg" : ""} ${accentFor(space.kind)}`} aria-hidden>{space.name[0]?.toUpperCase()}</span>
    </ViewTransition>
  );
}
