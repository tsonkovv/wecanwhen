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
import { ProFreeWeek, ProPitch, ProStart } from "@/components/app/ProHero";
import { useBillingSession } from "@/lib/cloud/billingSession";
import { glyph } from "@/components/ui/glyph";
import { ME, useAppState } from "@/lib/store";
import { spaceLabelById } from "@/lib/spaceName";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { activeLang, tr, trc, trn } from "@/lib/i18n";
import { visitorCurrency, type BillingCurrency } from "@/lib/billing";
import { freeIncludes, proIncludes } from "@/lib/proList";
import { ProStatusLine } from "@/components/app/ProStatusLine";
import { Button } from "@astryxdesign/core/Button";
import { giftsOn } from "@/lib/gift";
import "./pro-compare.css";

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

/**
 * The space this page is about: the one "See Pro" came from, or the one picked here. Null while a person
 * with several spaces hasn't said which (WCW-252: the first by the alphabet was paid for).
 */
function usePickedSpace(): [string | null, (id: string) => void] {
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    setPicked(new URLSearchParams(window.location.search).get("space"));
  }, []);
  return [picked, setPicked];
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
  const [picked, setPicked] = usePickedSpace();
  const spaces = (billing.session?.upgradableSpaces ?? owned ?? []).map((x) => ({ id: x.id, name: spaceLabelById(s?.spaces, x) }));
  // The free week costs nothing, so it starts from the space on screen; paying asks which one (ProOffer).
  const space = spaces.find((x) => x.id === picked) ?? spaces.find((x) => x.id === s?.activeSpaceId) ?? spaces[0] ?? null;
  // Somebody else runs the shared space: the one open in the app, else the first.
  const others = billing.session?.memberSpaces ?? [];
  const other = others.find((x) => x.id === (picked ?? s?.activeSpaceId)) ?? others[0];
  const member = other ? { id: other.id, name: spaceLabelById(s?.spaces, other) } : null;
  // WCW-D89/D96: Kč for Czech, € in the rest of the EU, $ elsewhere. One for the whole page.
  const [currency, setCurrency] = useState<BillingCurrency>(() => visitorCurrency(activeLang()));
  const compare = useCompare();
  const rows = compare.shown === "pro" ? proIncludes() : freeIncludes();
  const confirmed = poll.waitingFor !== null && billing.proSpaces.some((x) => !poll.waitingFor || x.id === poll.waitingFor);
  // Just paid, and Stripe's word isn't here yet: the page says so first and sells nothing (WCW-252).
  const waiting = poll.waitingFor !== null && !confirmed;
  // Everything this person runs has Pro: nothing to offer, so the page is about what they have.
  const has = billing.proSpaces.length > 0;
  const selling = !waiting && (!has || !!space);
  return (
    <VStack gap={6}>
      {/* A failed renewal comes first for the person who pays (WCW-D117). */}
      <PaymentProblems />
      {waiting && <Banner status="success" title={tr("Thanks! Stripe has your payment.")} description={tr("Pro switches on as soon as Stripe confirms it, usually within a minute. You will get a receipt by email.")} />}
      {has && (
        <VStack gap={3}>
          <Banner
            status="success"
            title={confirmed ? tr("Pro is on") : tr("You have Pro")}
            description={
              billing.proSpaces.length > 1
                ? tr("Pro is on in {spaces}. Everyone in these spaces can now add up to {n} people.", { spaces: billing.proSpaces.map((x) => spaceLabelById(s?.spaces, x)).join(", "), n: PLAN_LIMITS.pro.membersPerSharedSpace })
                : tr("Pro is on in {spaces}. Everyone in it can now add up to {n} people.", { spaces: billing.proSpaces.map((x) => spaceLabelById(s?.spaces, x)).join(", "), n: PLAN_LIMITS.pro.membersPerSharedSpace })
            }
          />
          {billing.proSpaces.map((x) => <ProStatusLine key={x.id} spaceId={x.id} spaceName={spaceLabelById(s?.spaces, x)} />)}
        </VStack>
      )}
      {selling ? (
        <>
          <ProPitch />
          {billing.error ? <Banner status="error" title={billing.error} /> : <ProStart ready={billing.ready} signedIn={billing.signedIn} space={space} spaces={spaces} member={member} named={has} onSpace={setPicked} currency={currency} />}
          {space && <ProFreeWeek space={space} />}
        </>
      ) : (
        <Heading level={1} type="display-3">WeCanWhen Pro</Heading>
      )}

      <VStack gap={3}>
        <HStack gap={3} vAlign="center" justify="between" wrap="wrap">
          <Heading level={2}>{compare.shown === "pro" ? tr("What Pro adds") : tr("On Free")}</Heading>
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
            {trn(proIncludes().length, "{n} Pro feature stays behind on Free. Switch back to Pro to see it.", "{n} Pro features stay behind on Free. Switch back to Pro to see them.")}
          </Text>
        )}
      </VStack>

      <ProOffer session={billing.session} signedIn={billing.signedIn} selling={selling} picked={picked} onPick={setPicked} currency={currency} onCurrency={setCurrency} />
      {/* Gift Pro (WCW-165): off until NEXT_PUBLIC_GIFTS=true after Plamen's OK. */}
      {giftsOn() && <Button variant="ghost" width="100%" label={tr("Give Pro as a gift")} href="/app/gift" />}
    </VStack>
  );
}
