"use client";
import { OFFER } from "@/lib/domain/offer";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { HStack } from "@astryxdesign/core/HStack";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { SelectableCard } from "@astryxdesign/core/SelectableCard";
import { SelectableCardGroup } from "@astryxdesign/core/SelectableCardGroup";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import "@/components/ui/refine.css";
import {
  billingEnv,
  createCheckout,
  createElementsCheckout,
  createPortal,
  foundingOffers,
  foundingPrices,
  getFoundingStatus,
  proPrices,
  stripeElementsKey,
  type BillingCurrency,
  type CheckoutPlan,
  type FoundingStatus,
  visitorCurrency,
  withdrawalRequestLine,
} from "@/lib/billing";
import { LADDER_ON } from "@/lib/domain/priceLadder";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { spaceLabelById } from "@/lib/spaceName";
import { useAppState } from "@/lib/store";
import { activeLang, tr, trNode } from "@/lib/i18n";
import { haptic, prefersReducedMotion } from "@/lib/prefs";
import { useGlide } from "@/components/ui/Glide";
import { glyph } from "@/components/ui/glyph";
import { countCheckoutOpened } from "@/lib/cloud/proExperiment";
import { linkedMoment, type CheckoutMoment, type LinkedMoment } from "@/lib/domain/proCheckout";
import { InPagePayment } from "./InPagePayment";
import { CheckoutSummary } from "./CheckoutSummary";
import { currentIntent, forgetIntent, markReturnToPro, rememberIntent } from "@/lib/planIntent";
import { countStep } from "@/lib/togetherCount";
import { PLAN_COUNT_ON } from "@/lib/domain/planCount";

/** Set by the cloud sign-in (WCW-018). Until then the purchase form is not shown. */
export interface CloudBillingSession {
  accessToken: string;
  /** Shared spaces where the signed-in person is owner or admin. */
  upgradableSpaces: { id: string; name: string }[];
  /** True if this person already pays for Pro somewhere (shows Manage billing). */
  isSponsor: boolean;
  /**
   * Spaces where this person pays for a running Pro subscription (WCW-D120 M2 b: Pro is bought
   * per space, so there can be several). Older sessions leave it out.
   */
  sponsoredSpaces?: { id: string; name: string }[];
  /** Account email, to prefill the receipt address in the in-page payment form (WCW-130). */
  email?: string | null;
}

/** The exit offer shows at most once per visit (this tab's session). Holds no personal data. */
const EXIT_KEY = "wcw.proExitShown";
function exitOfferDue(): boolean {
  try { return window.sessionStorage.getItem(EXIT_KEY) !== "1"; } catch { return false; }
}
function markExitShown() {
  try { window.sessionStorage.setItem(EXIT_KEY, "1"); } catch {}
}

function disabledLabel(enabled: boolean, signedIn: boolean): string {
  if (!enabled) return tr("Coming later");
  if (!signedIn) return tr("Sign in to get Pro");
  return tr("No shared space to upgrade");
}

/**
 * The plan picker and pay button. The lifetime pass shows whenever its places
 * are open (WCW-D92); `/app/pro?plan=lifetime` opens with it picked.
 */
export function ProOffer({ session = null, signedIn = !!session }: { session?: CloudBillingSession | null; signedIn?: boolean }) {
  const glide = useGlide();
  const appState = useAppState();
  const env = billingEnv();
  const elementsKey = stripeElementsKey();
  /** The plan being paid for in the in-page form; null shows the plan picker. */
  const [paying, setPaying] = useState<{ spaceId: string; plan: CheckoutPlan; currency: BillingCurrency; price: string } | null>(null);
  const [currency, setCurrency] = useState<BillingCurrency>("EUR");
  const [plan, setPlan] = useState<CheckoutPlan>("annual");
  const [founding, setFounding] = useState<FoundingStatus | null>(null);
  const [picked, setSpaceId] = useState("");
  // The session arrives after the first render; default to its first space until one is picked.
  const spaceId = session?.upgradableSpaces.some((s) => s.id === picked) ? picked : (session?.upgradableSpaces[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);
  /** Which moment linked here (`?from=`), counted when checkout opens (WCW-142). */
  const [from, setFrom] = useState<LinkedMoment | null>(null);
  /** Set once a plan was picked in the exit offer: that checkout counts as "exit". */
  const [viaExit, setViaExit] = useState(false);
  /** The exit offer, once per visit; `then` runs if the person still leaves. */
  const [exit, setExit] = useState<{ then: (() => void) | null } | null>(null);
  /** A `?plan=` link brings the plan picker into view once that plan can show. */
  const [linked, setLinked] = useState<CheckoutPlan | null>(null);
  /** A plan came with the visit (link or this tab's note): counted as carried to checkout. */
  const [carried, setCarried] = useState(false);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("checkout");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    if (c === "success" || c === "cancelled") setReturned(c);
    const wanted = new URLSearchParams(window.location.search).get("space");
    if (wanted && c !== "success") setSpaceId(wanted); // "See Pro" from a full space
    // The plan picked on the pricing section (WCW-D92 lifetime ticket, WCW-184 every plan):
    // from the link, or kept for this tab through sign-up and setup (lib/planIntent.ts).
    const linked = c === "success" ? null : currentIntent();
    if (c === "success") forgetIntent();
    if (linked) { setPlan(linked); setLinked(linked); setCarried(true); }
    setFrom(linkedMoment(window.location.search));

    setCurrency(visitorCurrency(activeLang())); // WCW-D89/D96: Kč for Czech, € in the rest of the EU, $ elsewhere
  }, []);

  useEffect(() => {
    // Founding places are counted on the server; without the count no founding offer shows.
    if (!LADDER_ON || !env.enabled) return;
    let live = true;
    getFoundingStatus(env).then((f) => live && setFounding(f)).catch(() => {});
    return () => { live = false; };
  }, [env.enabled, env.supabaseUrl, env.anonKey]); // eslint-disable-line react-hooks/exhaustive-deps -- env is rebuilt each render

  const p = proPrices(currency);
  const offers = foundingOffers(founding);
  useEffect(() => {
    if (!linked || (linked === "lifetime" && !offers.lifetime)) return;
    document.getElementById("pro-plans")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    setLinked(null); // eslint-disable-line react-hooks/set-state-in-effect -- one scroll per link
  }, [linked, offers.lifetime]);
  const fp = foundingPrices(currency, undefined, founding?.lifetime_sold ?? 0);
  const chosen: CheckoutPlan = plan === "lifetime" && !offers.lifetime ? "annual" : plan;
  const checkoutPlan: CheckoutPlan = chosen === "annual" && offers.annual ? "foundingAnnual" : chosen;
  const canBuy = env.enabled && !!session && !!spaceId;
  const router = useRouter();
  const offerSpace = session?.upgradableSpaces.find((s) => s.id === spaceId);
  const spaceName = offerSpace ? spaceLabelById(appState?.spaces, offerSpace) : "";
  // WCW-D120 M2 b: a second (third…) paid space is its own Pro at the same price; say so before the price.
  const sponsored = session?.sponsoredSpaces ?? [];
  const paidElsewhere = sponsored.filter((s) => s.id !== spaceId).map((s) => spaceLabelById(appState?.spaces, s));

  /**
   * WCW-142 exit offer: when someone leaves the Pro page or comes back from a
   * cancelled checkout without buying, offer pay-once lifetime (while places
   * last) or monthly, at today's prices. No new discount. Once per visit.
   */
  function offerExit(then: (() => void) | null): boolean {
    if (!canBuy || !exitOfferDue()) return false;
    markExitShown();
    setExit({ then });
    return true;
  }
  function leaveExit() {
    const then = exit?.then;
    setExit(null);
    then?.();
  }
  function pickFromExit(pl: CheckoutPlan) {
    haptic("select");
    setPlan(pl);
    setViaExit(true);
    setExit(null);
    document.getElementById("pro-plans")?.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens once, after the session has arrived from the server
    if (returned === "cancelled" && canBuy) offerExit(null);
  }, [returned, canBuy]); // eslint-disable-line react-hooks/exhaustive-deps -- offerExit only reads this render

  // Aggregate funnel (WCW-184): the summary was seen by someone who can pay now, once per page load.
  useEffect(() => {
    if (!canBuy || !PLAN_COUNT_ON) return;
    countStep("checkout_view");
    if (carried) countStep("intent_checkout_view");
  }, [canBuy, carried]);

  function startCheckout() {
    if (!session) return;
    countCheckoutOpened(spaceId, viaExit ? "exit" : (from ?? "direct") satisfies CheckoutMoment);
    if (elementsKey) setPaying({ spaceId, plan: checkoutPlan, currency, price });
    else void go(() => createCheckout(env, session.accessToken, spaceId, checkoutPlan, currency));
  }

  async function go(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      window.location.assign(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Something went wrong. Please try again."));
      setBusy(false);
    }
  }

  const price = checkoutPlan === "lifetime" ? fp.lifetime : checkoutPlan === "foundingAnnual" ? fp.annual : chosen === "annual" ? p.annual : p.monthly;

  if (paying && session && elementsKey) {
    return (
      <VStack gap={4}>
        <Text type="label">{tr("Pay securely · {price}", { price: paying.price })}</Text>
        <CheckoutSummary
          plan={paying.plan === "foundingAnnual" ? "annual" : paying.plan}
          foundingAnnual={paying.plan === "foundingAnnual"}
          price={paying.price}
          currency={paying.currency}
          spaceName={spaceName}
        />
        <InPagePayment
          publishableKey={elementsKey}
          clientSecret={() => createElementsCheckout(env, session.accessToken, paying.spaceId, paying.plan, paying.currency)}
          email={session.email}
          price={paying.price}
          requestLine={withdrawalRequestLine(paying.plan)}
          onBack={() => setPaying(null)}
        />
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Payment is handled by Stripe. The final price, including any VAT, is shown before you pay. Renews automatically until you cancel; cancel any time.")}</Text>
      </VStack>
    );
  }

  return (
    <VStack gap={4}>
      {returned === "success" && (
        <Banner status="success" title={tr("Thanks! Stripe has your payment.")} description={tr("Pro switches on as soon as Stripe confirms it, usually within a minute. You will get a receipt by email.")} />
      )}
      {returned === "cancelled" && <Banner status="info" title={tr("Checkout was cancelled")} description={tr("You have not been charged.")} />}

      <HStack gap={3} vAlign="center" justify="between" id="pro-plans">
        <Text type="label">{tr("Choose a plan")}</Text>
        <SegmentedControl label={tr("Currency")} value={currency} onChange={(v) => setCurrency(v as BillingCurrency)}>
          <SegmentedControlItem value="EUR" label="€" />
          <SegmentedControlItem value="CZK" label="Kč" />
          <SegmentedControlItem value="USD" label="$" />
        </SegmentedControl>
      </HStack>

      <SelectableCardGroup label={tr("Billing period")} isLabelHidden orientation="vertical" value={chosen} onChange={(v: string) => { setPlan(v as CheckoutPlan); rememberIntent(v as "annual" | "monthly" | "lifetime"); }}>
        <SelectableCard value="annual" label={tr("Annual")} padding={3}>
          {offers.annual ? (
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                <HStack gap={2} vAlign="center"><Text weight="semibold">{tr("Annual")}</Text><Badge variant="success" label={tr("Founding price")} /></HStack>
                <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} / year", { price: fp.annual })}</span></Text>
              </HStack>
              <Text type="supporting" color="secondary" textWrap="pretty">{trNode("{price} a month. Yours while you stay subscribed; later it is {list} a year.", { price: <span className="tnum">{fp.perMonth}</span>, list: <span className="tnum">{p.annual}</span> })}</Text>
            </VStack>
          ) : (
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                <HStack gap={2} vAlign="center"><Text weight="semibold">{tr("Annual")}</Text><Badge variant="success" label={tr("Save {pct}%", { pct: p.savePct })} /></HStack>
                <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} / year", { price: p.annual })}</span></Text>
              </HStack>
              <Text type="supporting" color="secondary">{trNode("{price} a month. Charged once a year until you cancel.", { price: <span className="tnum">{p.perMonth}</span> })}</Text>
            </VStack>
          )}
        </SelectableCard>
        <SelectableCard value="monthly" label={tr("Monthly")} padding={3}>
          <VStack gap={0.5}>
            <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
              <Text weight="semibold">{tr("Monthly")}</Text>
              <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} / month", { price: p.monthly })}</span></Text>
            </HStack>
            <Text type="supporting" color="secondary">{tr("Charged every month until you cancel.")}</Text>
          </VStack>
        </SelectableCard>
        {offers.lifetime && (
          <SelectableCard value="lifetime" label={tr("Lifetime")} padding={3}>
            <VStack gap={0.5}>
              <HStack gap={2} vAlign="center" justify="between" wrap="wrap">
                <Text weight="semibold">{tr("Lifetime")}</Text>
                <Text weight="semibold" className="tnum"><span style={{ whiteSpace: "nowrap" }}>{tr("{price} once", { price: fp.lifetime })}</span></Text>
              </HStack>
              <Text type="supporting" color="secondary" textWrap="pretty">{tr("One payment, no renewals. Pro stays on for this space.")}</Text>
              {fp.lifetimeEarly && <Text type="supporting" color="secondary" textWrap="pretty">{tr("Early-bird price for the first {count} groups.", { count: founding?.lifetime_early_cap ?? OFFER.founding.lifetimeEarlyCap })}</Text>}
            </VStack>
          </SelectableCard>
        )}
      </SelectableCardGroup>

      {canBuy && spaceName && paidElsewhere.length > 0 && (
        <Text type="supporting" color="secondary" textWrap="pretty" id="pro-separate">
          {tr("You already have Pro in {other}. This is a separate Pro for {space}, at the same price.", { other: paidElsewhere.join(", "), space: spaceName })}
        </Text>
      )}
      <CheckoutSummary
        plan={checkoutPlan === "foundingAnnual" ? "annual" : checkoutPlan}
        foundingAnnual={checkoutPlan === "foundingAnnual"}
        price={price}
        currency={currency}
        spaceName={canBuy ? spaceName : ""}
      />

      {canBuy && session.upgradableSpaces.length > 1 && (
        <Selector
          label={tr("Space to upgrade")}
          value={spaceId}
          onChange={(v) => v && setSpaceId(v)}
          options={session.upgradableSpaces.map((s) => ({ value: s.id, label: spaceLabelById(appState?.spaces, s) }))}
          presentation="adaptive"
        />
      )}

      {canBuy ? (
        <Button
          variant="primary"
          size="lg"
          width="100%"
          label={busy ? tr("Opening secure checkout…") : tr("Continue to payment · {price}", { price })}
          isLoading={busy}
          onClick={startCheckout}
        />
      ) : env.enabled && !signedIn ? (
        <Button variant="primary" size="lg" width="100%" label={tr("Sign in to get Pro")} href="/app/you" onClick={markReturnToPro} />
      ) : (
        <Button variant="primary" size="lg" width="100%" isDisabled label={disabledLabel(env.enabled, signedIn)} />
      )}
      {canBuy && <Text type="supporting" color="secondary" textWrap="pretty" id="withdrawal-request">{withdrawalRequestLine(checkoutPlan)}</Text>}
      {env.enabled && session?.isSponsor && (
        <Button variant="secondary" width="100%" label={tr("Manage billing")} isDisabled={busy} onClick={() => go(() => createPortal(env, session.accessToken))} />
      )}
      {env.enabled && session?.isSponsor && (sponsored.length > 1 || (canBuy && paidElsewhere.length > 0)) && (
        <Text type="supporting" color="secondary" textWrap="pretty" id="pro-each-space">
          {tr("Each space has its own Pro. Cancel one any time; the others keep going.")}
        </Text>
      )}
      {error && <div role="alert"><Banner status="error" title={error} /></div>}

      {env.enabled && signedIn && session && session.upgradableSpaces.length === 0 && (
        <Text type="supporting" color="secondary" textWrap="pretty">
          {tr("Pro is bought for a shared space you own or help run. Create one in Spaces, or ask its owner to make you an admin.")}
        </Text>
      )}
      {!env.enabled && (
        <Text type="supporting" color="secondary" textWrap="pretty" id="billing-note">
          {tr("Buying Pro opens soon. Until then, every shared space can try it free for 7 days, no card. The basics stay free: shared spaces, Find time, polls, shopping, to-dos and splitting costs.")}
        </Text>
      )}
      <Text type="supporting" color="secondary" textWrap="pretty">{tr("Payment is handled by Stripe. The final price, including any VAT, is shown before you pay. Renews automatically until you cancel; cancel any time.")}</Text>
      <Collapsible animatedLayout={glide} defaultIsOpen={false} trigger={<Text weight="semibold">{tr("Billing and cancelling")}</Text>}>
        <VStack gap={2}>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Cancel any time in Manage billing. Pro stays on until the end of the period you paid for, then the space returns to Free. Nobody is removed and nothing is deleted; you just can’t add new people while the space has more than Free allows (up to {big} in one space, up to {small} in the other).", { big: PLAN_LIMITS.free.membersPerSharedSpace, small: PLAN_LIMITS.free.smallSpaceMembers })}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Pro covers one shared space you choose. Your personal space is always free.")}</Text>
        </VStack>
      </Collapsible>
      <Button variant="secondary" width="100%" label={tr("Back to Today")} onClick={() => { if (!offerExit(() => router.push("/app"))) router.push("/app"); }} />

      <BottomSheet isOpen={!!exit} onOpenChange={(o) => { if (!o) leaveExit(); }} label={tr("Before you go")} height="hug" padding={4}>
        <VStack gap={4} id="pro-exit-offer">
          <VStack gap={1}>
            <HStack gap={2} vAlign="center" hAlign="between">
              <Heading level={2}>{tr("Before you go")}</Heading>
              <IconButton size="lg" label={tr("Close")} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("soft"); leaveExit(); }} />
            </HStack>
            <Text color="secondary" textWrap="pretty">{tr("Two simple ways to keep Pro in {space}, at today’s prices.", { space: spaceName })}</Text>
          </VStack>
          {offers.lifetime && (
            <VStack gap={1}>
              <Button variant="primary" size="lg" width="100%" label={tr("Pay once · {price}", { price: fp.lifetime })} onClick={() => pickFromExit("lifetime")} />
              <Text type="supporting" color="secondary" textWrap="pretty" justify="center">{tr("Pro for this space for as long as WeCanWhen runs.")}</Text>
            </VStack>
          )}
          <VStack gap={1}>
            <Button variant={offers.lifetime ? "secondary" : "primary"} size="lg" width="100%" label={tr("Monthly · {price}", { price: p.monthly })} onClick={() => pickFromExit("monthly")} />
            <Text type="supporting" color="secondary" textWrap="pretty" justify="center">{tr("Charged every month until you cancel.")}</Text>
          </VStack>
          <Button variant="ghost" width="100%" label={tr("No thanks")} onClick={leaveExit} />
        </VStack>
      </BottomSheet>
    </VStack>
  );
}
