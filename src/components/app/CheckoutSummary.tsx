"use client";
import { Card } from "@astryxdesign/core/Card";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Fragment } from "react";
import { useGlide } from "@/components/ui/Glide";
import { glyph } from "@/components/ui/glyph";
import type { BillingCurrency } from "@/lib/billing";
import { checkoutTerms, QUOTE } from "@/lib/domain/checkoutTerms";
import { intentLabel, type PaidIntent } from "@/lib/domain/planIntent";
import { msg, tr, useI18n } from "@/lib/i18n";
import "./checkout-summary.css";

const PLAN_NAME = {
  foundingLifetime: msg("Founding lifetime"),
  foundingAnnual: msg("Pro yearly, founding price"),
  proAnnual: msg("Pro yearly"),
  proMonthly: msg("Pro monthly"),
} as const;

const CURRENCY_NAME: Record<BillingCurrency, string> = {
  EUR: msg("Euro (EUR)"),
  CZK: msg("Czech koruna (CZK)"),
  USD: msg("US dollar (USD)"),
};

/** "€99 once", "€39.99 a year", "€6.99 a month". */
function priceLine(plan: PaidIntent, price: string): string {
  if (plan === "lifetime") return tr("{price} once", { price });
  return plan === "annual" ? tr("{price} / year", { price }) : tr("{price} / month", { price });
}

/** The plan name and price as one line, for the sign-up gate and the pay step. */
export function planHeadline(plan: PaidIntent, foundingAnnual: boolean, price: string | null): string {
  const name = tr(PLAN_NAME[intentLabel(plan, foundingAnnual)]);
  // Keep "1 990 Kč" and "99 $" whole when the line wraps.
  return price ? tr("{plan} · {price}", { plan: name, price: priceLine(plan, price.replace(/\s/g, "\u00a0")) }) : name;
}

/**
 * "Before you pay" (WCW-184, Muse P0-2): the plan, price and currency, the
 * space it is for and who pays, then renewal, cancelling, trial and refunds in
 * the words of /terms (domain/checkoutTerms.ts). Shown above the pay button and
 * on the pay step, before any card details. Adds no claim of its own.
 */
export function CheckoutSummary({ plan, foundingAnnual, price, currency, spaceName, brief = false }: {
  plan: PaidIntent;
  /** The yearly plan sells at the founding price right now (server count). */
  foundingAnnual: boolean;
  price: string;
  currency: BillingCurrency;
  /** The space Pro is bought for; empty before sign-in. */
  spaceName: string;
  /**
   * On the plans, when the pay step follows on this page and says all of it again before any card
   * detail: the facts stay in view, the quoted terms open with a tap (WCW-252).
   */
  brief?: boolean;
}) {
  useI18n();
  const glide = useGlide();
  const rows = checkoutTerms(plan, foundingAnnual);
  const quoted = (label: string, quotes: string[]) => (
    <Fragment key={label}>
      <dt>{tr(label)}</dt>
      <dd><Text type="supporting" color="secondary" textWrap="pretty">{quotes.map((q) => tr(q)).join(" ")}</Text></dd>
    </Fragment>
  );
  const terms = (
    <>
      <dt>{tr("Currency")}</dt>
      <dd><Text>{tr(CURRENCY_NAME[currency])}</Text></dd>
      {quoted(msg("Free trial"), [QUOTE.trial])}
      {rows.map((r) => quoted(r.label, r.quotes))}
    </>
  );
  const source = (
    <Text type="supporting" color="secondary" textWrap="pretty">
      {tr("Quoted from our terms, which are in English.")}{" "}
      <Link href={plan === "lifetime" ? "/terms#lifetime" : "/terms#refunds"} type="supporting">{tr("Read the full terms")}</Link>
    </Text>
  );
  return (
    <Card padding={4} id="checkout-summary" className="checkout-summary">
      <VStack gap={3}>
        <HStack gap={2} vAlign="center">
          <Icon icon={glyph("shield")} color="accent" />
          <Text weight="semibold">{tr("Before you pay")}</Text>
        </HStack>
        <dl className="checkout-facts">
          <dt>{tr("Your plan")}</dt>
          <dd><Text weight="semibold">{tr(PLAN_NAME[intentLabel(plan, foundingAnnual)])}</Text></dd>
          <dt>{tr("Price")}</dt>
          <dd><Text weight="semibold" className="tnum">{priceLine(plan, price)}</Text></dd>
          <dt>{tr("Who pays")}</dt>
          <dd>
            <Text textWrap="pretty">
              {spaceName
                ? tr("You pay. Everyone in {space} gets Pro.", { space: spaceName })
                : tr("One person pays. Everyone in the shared space gets Pro.")}
            </Text>
          </dd>
          {/* What the money does by itself is never behind a tap. */}
          {brief ? quoted(rows[0].label, rows[0].quotes.slice(0, 1)) : terms}
        </dl>
        <Divider />
        {brief ? (
          <Collapsible animatedLayout={glide} defaultIsOpen={false} trigger={<Text weight="semibold">{plan === "lifetime" ? tr("Trial and refunds: full text") : tr("Cancelling, trial and refunds: full text")}</Text>}>
            <VStack gap={3}><dl className="checkout-facts">{terms}</dl>{source}</VStack>
          </Collapsible>
        ) : source}
      </VStack>
    </Card>
  );
}
