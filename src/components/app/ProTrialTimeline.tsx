"use client";
import { useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { useProExperiment } from "@/lib/cloud/proExperiment";
import { trialTimeline, TRIAL_REMIND_BEFORE_DAYS, type TimelineStep } from "@/lib/domain/proCheckout";
import { tr, trn, useI18n } from "@/lib/i18n";
import { useProSpaces } from "@/lib/proSpaces";

const ICON = { on: "sparkles", remind: "bell", free: "home" } as const;

/**
 * The honest trial timeline on the Pro page (WCW-142, paywall plan): Pro is on
 * today, a reminder two days before the end, and back to Free on the last day
 * with nothing lost. Shown only while the space's trial runs or can start.
 */
export function ProTrialTimeline({ spaceId, spaceName }: { spaceId: string; spaceName: string }) {
  useI18n();
  const { state } = useProExperiment(spaceId);
  const paid = useProSpaces().has(spaceId) && !state?.trial?.active;
  const [now] = useState(() => Date.now());
  const t = trialTimeline(state, paid, now);
  if (!t) return null;
  const when = (s: TimelineStep) => (s.status === "current" && s.day === t.today ? tr("Today") : tr("Day {n}", { n: s.day }));
  const what = (s: TimelineStep) =>
    s.kind === "on"
      ? tr("Pro is on for everyone in {space}.", { space: spaceName })
      : s.kind === "remind"
        ? trn(TRIAL_REMIND_BEFORE_DAYS, "We remind you: {n} day of Pro left.", "We remind you: {n} days of Pro left.")
        : tr("{space} goes back to Free. Nothing is lost.", { space: spaceName });
  return (
    <Card padding={4}>
      <VStack gap={3}>
        <Text weight="semibold">{tr("How the free trial works")}</Text>
        <ol className="pro-timeline" aria-label={tr("How the free trial works")}>
          {t.steps.map((s) => (
            <li key={s.kind} data-status={s.status} aria-current={s.status === "current" ? "step" : undefined}>
              <HStack gap={3} vAlign="start">
                <Icon icon={glyph(s.status === "done" ? "checkCircle" : ICON[s.kind])} color={s.status === "done" ? "success" : s.status === "current" ? "accent" : "secondary"} />
                <VStack gap={0}>
                  <Text type="label" className="tnum">{when(s)}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{what(s)}</Text>
                </VStack>
              </HStack>
            </li>
          ))}
        </ol>
        <Text type="supporting" color="secondary">{tr("No card needed. Nothing to cancel.")}</Text>
      </VStack>
    </Card>
  );
}
