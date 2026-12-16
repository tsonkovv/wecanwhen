"use client";
/** One-tap "add again" chips for a shopping list (WCW-069), from what this space adds often. */
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { useBuySuggestions } from "@/lib/buys";
import { haptic } from "@/lib/prefs";
import { tr } from "@/lib/i18n";

export function BuyAgain({ spaceId, onList, onPick }: { spaceId: string; onList: string[]; onPick: (title: string) => void }) {
  const items = useBuySuggestions(spaceId, onList);
  if (!items.length) return null;
  return (
    <VStack gap={2}>
      <Text type="supporting" color="secondary" id={`buy-again-${spaceId}`}>{tr("Often on your list")}</Text>
      <HStack gap={2} wrap="wrap" role="group" aria-labelledby={`buy-again-${spaceId}`}>
        {items.map((t) => (
          <span key={t} className="quick-chip">
            <Button variant="secondary" label={t} icon={<Icon icon={glyph("plus")} />} onClick={() => { haptic("tap"); onPick(t); }} />
          </span>
        ))}
      </HStack>
    </VStack>
  );
}
