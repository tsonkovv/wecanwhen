"use client";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { tr } from "@/lib/i18n";
import type { ADD_KINDS } from "./kinds";

/** A kind you add a few times a year: one row under the six tiles, with what it is for (WCW-224). */
export function WideKind({ k, isOn, onPick }: { k: (typeof ADD_KINDS)[number]; /** On a page that keeps its choice in view. */ isOn?: boolean; onPick: () => void }) {
  return (
    <ClickableCard label={`${tr(k.label)}: ${tr(k.hint)}`} variant={isOn === false ? "default" : k.hue} elevation={isOn ? "low" : "none"} padding={3} onClick={onPick}>
      <HStack gap={3} vAlign="center">
        <Icon icon={glyph(k.icon)} size="lg" color={k.hue} />
        <VStack gap={0} className="grow">
          <Text weight="semibold">{tr(k.label)}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr(k.hint)}</Text>
        </VStack>
      </HStack>
    </ClickableCard>
  );
}
