"use client";
import { ViewTransition } from "react";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import type { Space } from "@/lib/store";
import { spaceLabel } from "@/lib/spaceName";

/**
 * A space's letter badge. The same badge appears in the Spaces list and on the
 * space page; giving both the same name lets it travel from one to the other
 * (shared element transition), so you see which space you opened.
 */
export function SpaceBadge({ space, large = false }: { space: Pick<Space, "id" | "name" | "kind">; large?: boolean }) {
  return (
    <ViewTransition name={`space-badge-${space.id}`} share="morph" default="none">
      <Tile className="space-badge" hue={hueFor(space.kind)} size={large ? "lg" : "md"}>{spaceLabel(space)[0]?.toUpperCase()}</Tile>
    </ViewTransition>
  );
}
