"use client";
import type { ReactNode } from "react";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { VStack } from "@astryxdesign/core/VStack";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { glyph } from "./glyph";

/** The top of a sheet with a form in it: its title, a line about it, and the way out. Once something is typed a swipe doesn't close it any more, so the X has to be there. */
export function SheetHead({ title, onClose, children }: { title: ReactNode; onClose: () => void; children?: ReactNode }) {
  return (
    <VStack gap={0.5}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Heading level={2} className="sheet-title">{title}</Heading>
        <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); onClose(); }} />
      </HStack>
      {children}
    </VStack>
  );
}
