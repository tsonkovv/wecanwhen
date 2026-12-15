"use client";
/**
 * One Pro prompt for Today (audit 2026-12-15). Cards that Pro unlocks (the shared
 * timeline, the monthly budget) stay quiet with a "Part of Pro" lock; this single
 * card, placed just above the first of them, carries the one call to action. When
 * the space can start the free trial (WCW-D73) it offers that; otherwise it links to Pro.
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { useExperimentStates } from "@/lib/proTrial";

/** "a and b", "a, b and c". */
export function joinWhat(items: string[]): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function TodayProPrompt({ spaceId, spaceName, what }: { spaceId: string; spaceName: string; what: string[] }) {
  const st = useExperimentStates().get(spaceId);
  const trial = !!st?.can_start_trial;
  const days = st?.trial_days ?? 7;
  return (
    <Card padding={4} className="today-pro" data-testid="today-pro">
      <HStack gap={3} vAlign="start">
        <Tile hue="purple"><Icon icon={glyph("star")} /></Tile>
        <VStack gap={2}>
          <VStack gap={0.5}>
            <Text weight="semibold">{trial ? `Try Pro free for ${days} days` : "More with Pro"}</Text>
            <Text color="secondary" textWrap="pretty">
              Unlocks {joinWhat(what)} for {spaceName}.{trial ? " No card needed." : ""}
            </Text>
          </VStack>
          <HStack>
            <Button variant="primary" label={trial ? `Start ${days} free days` : "See Pro"} href={`/app/pro?space=${encodeURIComponent(spaceId)}`} />
          </HStack>
        </VStack>
      </HStack>
    </Card>
  );
}

/** The quiet lock a gated card shows instead of its own button. */
export function ProLock() {
  return (
    <HStack gap={1} vAlign="center" className="pro-lock">
      <Icon icon={glyph("lock")} size="sm" color="secondary" />
      <Text type="supporting" color="secondary">Part of Pro</Text>
    </HStack>
  );
}
