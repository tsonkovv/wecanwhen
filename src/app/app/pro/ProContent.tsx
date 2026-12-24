"use client";
import { Banner } from "@astryxdesign/core/Banner";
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
import { PaymentProblems } from "@/components/app/PaymentProblem";
import { ProTrialCard } from "@/components/app/ProExperiment";
import { ProTrialTimeline } from "@/components/app/ProTrialTimeline";
import { useBillingSession } from "@/lib/cloud/billingSession";
import { glyph } from "@/components/ui/glyph";
import { ME, useAppState } from "@/lib/store";
import { spaceLabelById } from "@/lib/spaceName";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { msg, tr, trc, trn } from "@/lib/i18n";
import { ProStatusLine } from "@/components/app/ProStatusLine";
import { Button } from "@astryxdesign/core/Button";
import { giftsOn } from "@/lib/gift";
import "./pro-compare.css";

// Only what is built and enforced on the server is listed as included (WCW-010).
// English keys (msg), shown through tr() so the list follows the app language (WCW-099).
const included = () => [
  tr("Up to {pro} people in the space (Free: up to {free})", { pro: PLAN_LIMITS.pro.membersPerSharedSpace, free: PLAN_LIMITS.free.membersPerSharedSpace }),
  ...[
    msg("Doesn’t count toward your 2 free shared spaces"),
    msg("Day by day: the hour you’re all free, nights included"),
    msg("To-dos with a time, place, notes or just for you"),
    msg("A shared monthly budget that updates live"),
    msg("Arrange Today your way"),
    msg("Ten more profile pictures, printed in gold"),
    msg("More alerts: to-dos, long-term reminders, free together, shopping, your own quiet hours"),
    msg("Everyone in the space benefits, not just you"),
  ].map((t) => tr(t)),
];
// What every shared space keeps on Free (same promise as the billing note in ProOffer).
const onFree = () => [
  tr("Up to {n} people in a shared space", { n: PLAN_LIMITS.free.membersPerSharedSpace }),
  ...[msg("Find time, polls and plans"), msg("Shopping, to-dos and splitting costs"), msg("Your personal space, always free")].map((t) => tr(t)),
];
const planned = () => [msg("Advanced shift patterns and availability rules"), msg("Meal plans and pantry"), msg("Detailed budgets and exports")].map((t) => tr(t));

type View = "pro" | "free";
/** How long the Pro rows take to fall off before Free's rows replace them (matches pro-compare.css). */
const FALL_MS = 640;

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
  // While checkout is off there is no billing session: offer the trial for shared spaces this person owns (the server re-checks).
  const s = useAppState();
  const owned = s?.spaces.filter((x) => x.kind !== "personal" && x.owner === ME).map((x) => ({ id: x.id, name: x.name }));
  // Straight after sign-up the first shared space is still being saved when the Pro page
  // opens with the plan picked on pricing (WCW-184): the server doesn't list it yet and the
  // page would say "No shared space to upgrade". While this device has a shared space of its
  // own that the server hasn't listed, ask again every 2 s, up to 6 times.
  const [retry, setRetry] = useState(0);
  const billing = useBillingSession(poll.key * 100 + retry);
  const notListed = billing.signedIn && !!billing.session && billing.session.upgradableSpaces.length === 0 && (owned?.length ?? 0) > 0;
  useEffect(() => {
    if (!notListed || retry >= 6) return;
    const t = window.setTimeout(() => setRetry((r) => r + 1), 2000);
    return () => window.clearTimeout(t);
  }, [notListed, retry]);
  const trialSpace = useTrialCandidate(billing.session?.upgradableSpaces ?? owned);
  const compare = useCompare();
  const rows = compare.shown === "pro" ? included() : onFree();
  const confirmed = poll.waitingFor !== null && billing.proSpaces.some((s) => !poll.waitingFor || s.id === poll.waitingFor);
  return (
    <VStack gap={5}>
      <VStack gap={2} hAlign="center">
        <img src="/brand/icon.svg" alt="" width={64} height={64} />
        <Heading level={1} type="display-3" justify="center">WeCanWhen Pro</Heading>
        <Text color="secondary" justify="center">{tr("More room for your people.")}</Text>
      </VStack>
      {/* A failed renewal comes first for the person who pays (WCW-D117). */}
      <PaymentProblems />
      <Banner status="info" title={tr("Pay for one space, not per person")} description={tr("Pro applies to one shared space you choose, and everyone in it benefits.")} />
      <HStack gap={3} vAlign="center" justify="between">
        <Text type="label">{compare.shown === "pro" ? tr("Included") : tr("On Free")}</Text>
        <SegmentedControl label={tr("Compare plans")} value={compare.view} onChange={(v) => compare.pick(v as View)}>
          <SegmentedControlItem value="pro" label="Pro" />
          <SegmentedControlItem value="free" label={trc("plan", "Free")} />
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
          {trn(included().length, "{n} Pro feature stays behind on Free. Switch back to Pro to see it.", "{n} Pro features stay behind on Free. Switch back to Pro to see them.")}
        </Text>
      )}
      <Text type="supporting" color="secondary">{tr("Planned for Pro later: {list}.", { list: planned().join(" · ") })}</Text>
      {billing.proSpaces.length > 0 && (
        <Banner
          status="success"
          title={confirmed ? tr("Pro is on") : tr("You have Pro")}
          description={
            billing.proSpaces.length > 1
              ? tr("Pro is on in {spaces}. Everyone in these spaces can now add up to {n} people.", { spaces: billing.proSpaces.map((x) => spaceLabelById(s?.spaces, x)).join(", "), n: PLAN_LIMITS.pro.membersPerSharedSpace })
              : tr("Pro is on in {spaces}. Everyone in it can now add up to {n} people.", { spaces: billing.proSpaces.map((x) => spaceLabelById(s?.spaces, x)).join(", "), n: PLAN_LIMITS.pro.membersPerSharedSpace })
          }
        />
      )}
      {billing.proSpaces.map((x) => <ProStatusLine key={x.id} spaceId={x.id} spaceName={spaceLabelById(s?.spaces, x)} />)}
      {billing.error && <Banner status="error" title={billing.error} />}
      {trialSpace && <ProTrialCard spaceId={trialSpace.id} spaceName={spaceLabelById(s?.spaces, trialSpace)} />}
      {trialSpace && <ProTrialTimeline spaceId={trialSpace.id} spaceName={spaceLabelById(s?.spaces, trialSpace)} />}
      <ProOffer session={billing.session} signedIn={billing.signedIn} />
      {/* Gift Pro (WCW-165): off until NEXT_PUBLIC_GIFTS=true after Plamen's OK. */}
      {giftsOn() && <Button variant="ghost" width="100%" label={tr("Give Pro as a gift")} href="/app/gift" />}
    </VStack>
  );
}
