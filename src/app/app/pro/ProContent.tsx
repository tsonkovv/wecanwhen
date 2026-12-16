"use client";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState, type CSSProperties } from "react";
import { ProOffer } from "@/components/app/ProOffer";
import { ProTrialCard } from "@/components/app/ProExperiment";
import { useBillingSession } from "@/lib/cloud/billingSession";
import { glyph } from "@/components/ui/glyph";
import { ME, useAppState } from "@/lib/store";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import "./pro-compare.css";

// Only what is built and enforced on the server is listed as included (WCW-010).
const included = [
  `Up to ${PLAN_LIMITS.pro.membersPerSharedSpace} people in the space (Free: up to ${PLAN_LIMITS.free.membersPerSharedSpace})`,
  "Doesn’t count toward your 2 free shared spaces",
  "Day by day: the hour you’re all free, nights included",
  "To-dos with a time, place, notes or just for you",
  "A shared monthly budget that updates live",
  "Arrange Today your way",
  "More alerts: to-dos, free together, shopping, your own quiet hours",
  "Everyone in the space benefits, not just you",
];
// What every shared space keeps on Free (same promise as the billing note in ProOffer).
const onFree = [
  `Up to ${PLAN_LIMITS.free.membersPerSharedSpace} people in a shared space`,
  "Find time, polls and plans",
  "Shopping, to-dos and splitting costs",
  "Your personal space, always free",
];
const planned = ["Advanced shift patterns and availability rules", "Meal plans and pantry", "Detailed budgets and exports"];

type View = "pro" | "free";
/** How long the Pro rows take to fall off before Free's rows replace them (matches pro-compare.css). */
const FALL_MS = 600;

/**
 * Pro / Free switch over "Included" (WCW-110): on Free the Pro rows tip and fall out
 * of the card, then what Free keeps takes their place; back on Pro they drop in again.
 * Reduced motion swaps the lists at once.
 */
function useCompare() {
  const [view, setView] = useState<View>("pro");
  const [shown, setShown] = useState<View>("pro");
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    if (view === shown) return;
    const t = window.setTimeout(() => setShown(view), FALL_MS);
    return () => window.clearTimeout(t);
  }, [view, shown]);
  const pick = (v: View) => {
    if (v === view) return;
    haptic("select");
    setMoved(true);
    setView(v);
    if (v === "pro" || prefersReducedMotion()) setShown(v);
  };
  return { view, shown, falling: view !== shown, moved, pick };
}

/** After Stripe Checkout, re-read status every 5 s for up to a minute until the webhook has switched Pro on. */
function useConfirmPoll(): { key: number; waitingFor: string | null } {
  const [key, setKey] = useState(0);
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("checkout") !== "success") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    setWaitingFor(q.get("space") ?? "");
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      setKey((k) => k + 1);
      if (n >= 12) window.clearInterval(t);
    }, 5000);
    return () => window.clearInterval(t);
  }, []);
  return { key, waitingFor };
}

/** The space the trial card offers: the one "See Pro" came from, else the first the person can upgrade. */
function useTrialCandidate(spaces: { id: string; name: string }[] | undefined) {
  const [wanted, setWanted] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    setWanted(new URLSearchParams(window.location.search).get("space"));
  }, []);
  return spaces?.find((s) => s.id === wanted) ?? spaces?.[0] ?? null;
}

export function ProContent() {
  const poll = useConfirmPoll();
  const billing = useBillingSession(poll.key);
  // While checkout is off there is no billing session: offer the trial for shared spaces this person owns (the server re-checks).
  const s = useAppState();
  const owned = s?.spaces.filter((x) => x.kind !== "personal" && x.owner === ME).map((x) => ({ id: x.id, name: x.name }));
  const trialSpace = useTrialCandidate(billing.session?.upgradableSpaces ?? owned);
  const compare = useCompare();
  const rows = compare.shown === "pro" ? included : onFree;
  const confirmed = poll.waitingFor !== null && billing.proSpaces.some((s) => !poll.waitingFor || s.id === poll.waitingFor);
  return (
    <VStack gap={5}>
      <VStack gap={2} hAlign="center">
        <img src="/brand/icon.svg" alt="" width={64} height={64} />
        <Heading level={1} type="display-3" justify="center">WeCanWhen Pro</Heading>
        <Text color="secondary" justify="center">More room for your people.</Text>
      </VStack>
      <Banner status="info" title="Pay for one space, not per person" description="Pro applies to one shared space you choose, and everyone in it benefits." />
      <HStack gap={3} vAlign="center" justify="between">
        <Text type="label">{compare.shown === "pro" ? "Included" : "On Free"}</Text>
        <SegmentedControl label="Compare plans" value={compare.view} onChange={(v) => compare.pick(v as View)}>
          <SegmentedControlItem value="pro" label="Pro" />
          <SegmentedControlItem value="free" label="Free" />
        </SegmentedControl>
      </HStack>
      <div className="pro-compare" data-falling={compare.falling || undefined} data-moved={compare.moved || undefined}>
        <Card padding={0}>
          <List hasDividers>
            {rows.map((b, i) => (
              <ListItem
                key={`${compare.shown}-${b}`}
                className="pro-compare-row"
                style={{ "--i": i } as CSSProperties}
                startContent={<Icon icon={glyph("checkCircle")} color="success" />}
                label={<Text textWrap="pretty">{b}</Text>}
              />
            ))}
          </List>
        </Card>
      </div>
      {compare.shown === "free" && (
        <Text type="supporting" color="secondary" textWrap="pretty" aria-live="polite">
          {included.length} Pro features stay behind on Free. Switch back to Pro to see them.
        </Text>
      )}
      <Text type="supporting" color="secondary">Planned for Pro later: {planned.join(" · ")}.</Text>
      {billing.proSpaces.length > 0 && (
        <Banner
          status="success"
          title={confirmed ? "Pro is on" : "You have Pro"}
          description={`Pro is on in ${billing.proSpaces.map((s) => s.name).join(", ")}. Everyone in ${billing.proSpaces.length > 1 ? "these spaces" : "it"} can now add up to ${PLAN_LIMITS.pro.membersPerSharedSpace} people.`}
        />
      )}
      {billing.error && <Banner status="error" title={billing.error} />}
      {trialSpace && <ProTrialCard spaceId={trialSpace.id} spaceName={trialSpace.name} />}
      <ProOffer session={billing.session} signedIn={billing.signedIn} />
      <Button variant="secondary" width="100%" label="Back to Today" href="/app" />
    </VStack>
  );
}
