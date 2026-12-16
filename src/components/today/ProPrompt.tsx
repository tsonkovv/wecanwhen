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
import { list, tr, trn } from "@/lib/i18n";

/** "a and b", "a, b and c". */
export function joinWhat(items: string[]): string {
  return list(items);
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
            <Text weight="semibold">{trial ? trn(days, "Try Pro free for {n} day", "Try Pro free for {n} days") : tr("More with Pro")}</Text>
            <Text color="secondary" textWrap="pretty">
              {trial ? tr("Unlocks {what} for {space}. No card needed.", { what: joinWhat(what), space: spaceName }) : tr("Unlocks {what} for {space}.", { what: joinWhat(what), space: spaceName })}
            </Text>
          </VStack>
          <HStack>
            <Button variant="primary" label={trial ? trn(days, "Start {n} free day", "Start {n} free days") : tr("See Pro")} href={`/app/pro?space=${encodeURIComponent(spaceId)}`} />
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
      <Text type="supporting" color="secondary">{tr("Part of Pro")}</Text>
    </HStack>
  );
}
