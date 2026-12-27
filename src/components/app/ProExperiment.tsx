"use client";
/**
 * The quiet trial line under a space's name (WCW-060 / WCW-D68). Renders nothing unless the
 * experiment is on (build flag + server switch) and the person is signed in to a shared space.
 * The free week itself is offered on the Pro page (ProHero.tsx) and by ProMoments.tsx.
 */
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { trialLine } from "@/lib/domain/proExperiment";
import { countProStep, useProExperiment } from "@/lib/cloud/proExperiment";
import { useProSpaces } from "@/lib/proSpaces";
import { tr, trn, useI18n } from "@/lib/i18n";

function proHref(spaceId: string) {
  return `/app/pro?space=${encodeURIComponent(spaceId)}`;
}

/** One quiet line under a space's name: days left near the end, then a week-long note that it ended. */
export function TrialLine({ spaceId }: { spaceId: string }) {
  useI18n();
  const { state } = useProExperiment(spaceId);
  const paid = useProSpaces().has(spaceId);
  const [now] = useState(() => Date.now());
  const line = trialLine(state, paid, now);
  const variant = state?.variant;
  const kind = line?.kind;

  useEffect(() => {
    if (kind) countProStep(variant, kind === "ending" ? "trial_ending_shown" : "trial_ended_shown");
  }, [kind, variant]);

  if (!line) return null;
  return (
    <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
      <Text type="supporting" color="secondary" textWrap="pretty">{line.kind === "ending" ? (line.daysLeft === 1 ? tr("Last day of Pro.") : trn(line.daysLeft, "{n} day of Pro left.", "{n} days of Pro left.")) : tr(line.text)}</Text>
      <Button variant="ghost" size="sm" label={line.kind === "ending" ? tr("Keep Pro") : tr("See Pro")} href={proHref(spaceId)} onClick={() => countProStep(variant, "see_pro_tapped")} />
    </HStack>
  );
}
