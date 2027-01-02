"use client";
/** One-tap "add again" chips for a shopping list (WCW-069), from what this space adds often. */
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { IdeaRows } from "@/components/app/add/Chips";
import { glyph } from "@/components/ui/glyph";
import { useBuySuggestions } from "@/lib/buys";
import { haptic } from "@/lib/prefs";
import { tr } from "@/lib/i18n";

/** `rows`: how many lines of chips. One over the list itself, so the list stays the first thing there (WCW-220). */
export function BuyAgain({ spaceId, onList, onPick, rows = 2 }: { spaceId: string; onList: string[]; onPick: (title: string) => void; rows?: number }) {
  const items = useBuySuggestions(spaceId, onList);
  if (!items.length) return null;
  return (
    <VStack gap={2}>
      <Text type="supporting" color="secondary">{tr("Often on your list")}</Text>
      <IdeaRows label={tr("Often on your list")} rows={rows}>
        {items.map((t) => (
          <span key={t} className="quick-chip">
            <Button variant="secondary" label={t} icon={<Icon icon={glyph("plus")} />} onClick={() => { haptic("tap"); onPick(t); }} />
          </span>
        ))}
      </IdeaRows>
    </VStack>
  );
}
