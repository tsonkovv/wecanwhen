"use client";
import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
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
import { tr, trNode, useI18n } from "@/lib/i18n";
import "@/components/ui/refine.css";
import {
  billingEnv,
  createCheckout,
  createPortal,
  PRO_PRICE_LABELS,
  type BillingCurrency,
  type Plan,
} from "@/lib/billing";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";

/** Set by the cloud sign-in (WCW-018). Until then the purchase form is not shown. */
export interface CloudBillingSession {
  accessToken: string;
  /** Shared spaces where the signed-in person is owner or admin. */
  upgradableSpaces: { id: string; name: string }[];
  /** True if this person already pays for Pro somewhere (shows Manage billing). */
  isSponsor: boolean;
}

const PER_MONTH: Record<BillingCurrency, string> = { EUR: "≈ €3.33", CZK: "≈ 67 Kč" };

function disabledLabel(enabled: boolean, signedIn: boolean): string {
  if (!enabled) return tr("Coming later");
  if (!signedIn) return tr("Sign in to upgrade a shared space");
  return tr("No shared space to upgrade");
}

export function ProOffer({ session = null, signedIn = !!session }: { session?: CloudBillingSession | null; signedIn?: boolean }) {
  useI18n();
  const env = billingEnv();
  const [currency, setCurrency] = useState<BillingCurrency>("EUR");
  const [plan, setPlan] = useState<Plan>("annual");
  const [picked, setSpaceId] = useState("");
  // The session arrives after the first render; default to its first space until one is picked.
  const spaceId = session?.upgradableSpaces.some((s) => s.id === picked) ? picked : (session?.upgradableSpaces[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("checkout");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    if (c === "success" || c === "cancelled") setReturned(c);
    const wanted = new URLSearchParams(window.location.search).get("space");
    if (wanted && c !== "success") setSpaceId(wanted); // "See Pro" from a full space

    if (navigator.language?.toLowerCase().startsWith("cs")) setCurrency("CZK");
  }, []);

  const p = PRO_PRICE_LABELS[currency];
  const canBuy = env.enabled && !!session && !!spaceId;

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

  const price = plan === "annual" ? p.annual : p.monthly;

  return (
    <VStack gap={4}>
      {returned === "success" && (
        <Banner status="success" title={tr("Thanks! Stripe has your payment.")} description={tr("Pro switches on as soon as Stripe confirms it, usually within a minute. You will get a receipt by email.")} />
      )}
      {returned === "cancelled" && <Banner status="info" title={tr("Checkout was cancelled")} description={tr("You have not been charged.")} />}

      <HStack gap={3} vAlign="center" justify="between">
        <Text type="label">{tr("Choose a plan")}</Text>
        <SegmentedControl label={tr("Currency")} value={currency} onChange={(v) => setCurrency(v as BillingCurrency)}>
          <SegmentedControlItem value="EUR" label="€ EUR" />
          <SegmentedControlItem value="CZK" label="Kč CZK" />
        </SegmentedControl>
      </HStack>

      <SelectableCardGroup label={tr("Billing period")} isLabelHidden orientation="vertical" value={plan} onChange={(v: string) => setPlan(v as Plan)}>
        <SelectableCard value="annual" label={tr("Annual")} padding={3}>
          <VStack gap={0.5}>
            <HStack gap={2} vAlign="center" justify="between">
              <HStack gap={2} vAlign="center"><Text weight="semibold">{tr("Annual")}</Text><Badge variant="success" label={tr("Save 33%")} /></HStack>
              <Text weight="semibold" className="tnum">{tr("{price} / year", { price: p.annual })}</Text>
            </HStack>
            <Text type="supporting" color="secondary">{trNode("{price} a month. Charged once a year until you cancel.", { price: <span className="tnum">{PER_MONTH[currency]}</span> })}</Text>
          </VStack>
        </SelectableCard>
        <SelectableCard value="monthly" label={tr("Monthly")} padding={3}>
          <VStack gap={0.5}>
            <HStack gap={2} vAlign="center" justify="between">
              <Text weight="semibold">{tr("Monthly")}</Text>
              <Text weight="semibold" className="tnum">{tr("{price} / month", { price: p.monthly })}</Text>
            </HStack>
            <Text type="supporting" color="secondary">{tr("Charged every month until you cancel.")}</Text>
          </VStack>
        </SelectableCard>
      </SelectableCardGroup>

      {canBuy && session.upgradableSpaces.length > 1 && (
        <Selector
          label={tr("Space to upgrade")}
          value={spaceId}
          onChange={(v) => v && setSpaceId(v)}
          options={session.upgradableSpaces.map((s) => ({ value: s.id, label: s.name }))}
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
          onClick={() => go(() => createCheckout(env, session.accessToken, spaceId, plan, currency))}
        />
      ) : env.enabled && !signedIn ? (
        <Button variant="primary" size="lg" width="100%" label={tr("Sign in to upgrade a shared space")} href="/app/you" />
      ) : (
        <Button variant="primary" size="lg" width="100%" isDisabled label={disabledLabel(env.enabled, signedIn)} />
      )}
      {env.enabled && session?.isSponsor && (
        <Button variant="secondary" width="100%" label={tr("Manage billing")} isDisabled={busy} onClick={() => go(() => createPortal(env, session.accessToken))} />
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
      <Collapsible defaultIsOpen={false} trigger={<Text weight="semibold">{tr("Billing and cancelling")}</Text>}>
        <VStack gap={2}>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Cancel any time in Manage billing. Pro stays on until the end of the period you paid for, then the space returns to Free. Nobody is removed and nothing is deleted; you just can’t add new people while the space has more than Free allows (up to {a} in one space, up to {b} in the other).", { a: PLAN_LIMITS.free.membersPerSharedSpace, b: PLAN_LIMITS.free.smallSpaceMembers })}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{tr("Pro covers one shared space you choose. Your personal space is always free.")}</Text>
        </VStack>
      </Collapsible>
    </VStack>
  );
}
