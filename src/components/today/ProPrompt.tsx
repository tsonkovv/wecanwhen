"use client";
/**
 * The one way to Pro on Today (audit 2026-12-15). When Pro unlocks one card there, the line in
 * that card says what it adds and carries the button (WCW-226). When it unlocks more (the shared
 * timeline and the monthly budget), they stay quiet with a "Part of Pro" lock and a single card
 * above the first carries it. When the space can start the free trial (WCW-D73) it offers that;
 * otherwise it links to Pro.
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { TRIAL_DAYS } from "@/lib/domain/proExperiment";
import { useExperimentStates } from "@/lib/proTrial";
import { list, tr, trn } from "@/lib/i18n";

/** "a and b", "a, b and c". */
export function joinWhat(items: string[]): string {
  return list(items);
}

function useOffer(spaceId: string) {
  const st = useExperimentStates().get(spaceId);
  return { trial: !!st?.can_start_trial, days: st?.trial_days ?? TRIAL_DAYS, href: `/app/pro?space=${encodeURIComponent(spaceId)}` };
}

/** What Pro adds to a card, on one line of that card: with the way there, or only a lock. */
export function ProLine({ spaceId, isAsk, children }: { spaceId: string; isAsk: boolean; children: string }) {
  const { trial, days, href } = useOffer(spaceId);
  return (
    <HStack justify="between" vAlign="center" gap={3} wrap="wrap" className="pro-line btn-wrap">
      <Text type="supporting" color="secondary" textWrap="pretty">{isAsk && trial ? `${children} ${tr("No card needed. Nothing to cancel.")}` : children}</Text>
      {isAsk ? <Button variant="secondary" label={trial ? trn(days, "Try Pro free for {n} day", "Try Pro free for {n} days") : tr("See Pro")} href={href} /> : <ProLock />}
    </HStack>
  );
}

export function TodayProPrompt({ spaceId, spaceName, what }: { spaceId: string; spaceName: string; what: string[] }) {
  const { trial, days, href } = useOffer(spaceId);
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
            <Button variant="primary" label={trial ? trn(days, "Start {n} free day", "Start {n} free days") : tr("See Pro")} href={href} />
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
