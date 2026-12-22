"use client";
/**
 * Paywall (A) and free trial (B) surfaces, WCW-060 / WCW-D68. All render
 * nothing unless the experiment is on (build flag + server switch) and the
 * person is signed in to a shared space. Copy is plain and short on purpose.
 */
import { useEffect, useState } from "react";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { proPrices, visitorCurrency } from "@/lib/billing";
import { haptic } from "@/lib/prefs";
import { lockedFeatureView, trialLine } from "@/lib/domain/proExperiment";
import { countProStep, useProExperiment } from "@/lib/cloud/proExperiment";
import { useProSpaces } from "@/lib/proSpaces";
import { activeLang, tr, trn, useI18n } from "@/lib/i18n";

function proHref(spaceId: string) {
  return `/app/pro?space=${encodeURIComponent(spaceId)}`;
}

function StartTrial({ spaceName, days, start, onStarted }: { spaceName: string; days: number; start: () => Promise<void>; onStarted?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <VStack gap={3}>
      <Text textWrap="pretty">
        {trn(days, "Everyone in {space} gets Pro for {n} day. No card, nothing to cancel. When it ends you keep everything you made; only the Pro extras pause.", "Everyone in {space} gets Pro for {n} days. No card, nothing to cancel. When it ends you keep everything you made; only the Pro extras pause.", { space: spaceName })}
      </Text>
      <Button
        variant="primary"
        size="lg"
        width="100%"
        label={busy ? tr("Starting…") : trn(days, "Start {n} free day", "Start {n} free days")}
        isLoading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await start();
            onStarted?.();
          } catch (e) {
            setError(e instanceof Error ? e.message : tr("The trial could not start. Please try again."));
          } finally {
            setBusy(false);
          }
        }}
      />
      {error && <div role="alert"><Banner status="error" title={error} /></div>}
    </VStack>
  );
}

/**
 * Shown when someone taps a Pro feature in a space without Pro. Feature
 * threads open it from their locked control; the shared Pro check (T-039)
 * decides when a feature is locked.
 */
export function ProLockedSheet({
  isOpen,
  onOpenChange,
  spaceId,
  spaceName,
  feature,
  what,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  spaceId: string;
  spaceName: string;
  /** Short name, e.g. "Your own home layout". */
  feature: string;
  /** One sentence on what it does for them. */
  what: string;
}) {
  useI18n();
  const { state, start } = useProExperiment(spaceId);
  const paid = useProSpaces().has(spaceId);
  const [now] = useState(() => Date.now());
  const view = lockedFeatureView(state, paid, now);
  const variant = state?.variant;

  useEffect(() => {
    if (!isOpen) return;
    countProStep(variant, view === "trial_offer" ? "trial_offer_shown" : "paywall_shown");
  }, [isOpen, variant, view]);

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange} label={feature} height="hug" padding={4}>
      <VStack gap={4}>
        {/* One sheet header everywhere (WCW-069): title, X at the end. */}
        <VStack gap={1}>
          <HStack gap={2} vAlign="center" hAlign="between">
            <Heading level={2}>{feature}</Heading>
            <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); onOpenChange(false); }} />
          </HStack>
          <Text color="secondary" textWrap="pretty">{what}</Text>
        </VStack>
        {view === "open" ? (
          <Text>{tr("Pro is on in {space}.", { space: spaceName })}</Text>
        ) : view === "trial_offer" && state ? (
          <StartTrial spaceName={spaceName} days={state.trial_days} start={start} onStarted={() => onOpenChange(false)} />
        ) : (
          <VStack gap={3}>
            <Text textWrap="pretty">
              {tr("This is part of Pro: {price} a year for the whole space, not per person. Everything you use for free stays free.", { price: proPrices(visitorCurrency(activeLang())).annual })}
            </Text>
            <Button variant="primary" size="lg" width="100%" label={tr("See Pro")} href={proHref(spaceId)} onClick={() => countProStep(variant, "see_pro_tapped")} />
          </VStack>
        )}
        <Button variant="ghost" width="100%" label={tr("Not now")} onClick={() => onOpenChange(false)} />
      </VStack>
    </BottomSheet>
  );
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

/** On the Pro page: the trial offer for the space being upgraded, when it is in the trial group. */
export function ProTrialCard({ spaceId, spaceName }: { spaceId: string; spaceName: string }) {
  useI18n();
  const { state, start } = useProExperiment(spaceId);
  const paid = useProSpaces().has(spaceId);
  const [now] = useState(() => Date.now());
  const view = lockedFeatureView(state, paid, now);
  const variant = state?.variant;
  useEffect(() => {
    if (view === "trial_offer") countProStep(variant, "trial_offer_shown");
  }, [view, variant]);
  if (view !== "trial_offer" || !state) return null;
  return (
    <Card padding={4}>
      <VStack gap={3}>
        <Text weight="semibold">{tr("Try Pro in {space} first", { space: spaceName })}</Text>
        <StartTrial spaceName={spaceName} days={state.trial_days} start={start} />
      </VStack>
    </Card>
  );
}
