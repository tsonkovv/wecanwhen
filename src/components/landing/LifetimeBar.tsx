"use client";
import { FOUNDING_LIFETIME_CAP } from "@/lib/domain/priceLadder";
import { sitePrice } from "@/lib/site/t";
import { useSiteT } from "./SiteLang";
import { useLifetimeOffer, useSiteCurrency } from "./useLifetimeOffer";

/**
 * One quiet line above the top bar (Plamen 2026-12-16: "on the header so they see it
 * immediately"). Scrolls away with the page, so the sticky top bar stays as it was;
 * the link jumps to the lifetime ticket in Pricing, where the terms are. Hidden once
 * the offer has closed. Named "Founding lifetime" so its 100 isn't read as the
 * founding yearly's 1,000 (stranger audit 2026-12-19).
 */
export function LifetimeBar() {
  const { lang, t } = useSiteT();
  const currency = useSiteCurrency(lang);
  const o = useLifetimeOffer(currency);
  if (!o.open) return null;
  const price = sitePrice(lang, currency, o.amount).replace(/\s/g, "\u00a0");
  return (
    <p className="lp-lifebar">
      <span>
        {o.early
          ? t("Founding lifetime: Pro for life, {price} once, for the first {count} groups", { count: o.stepSize, price })
          : t("Founding lifetime: Pro for life, {price} once, {cap} groups in all", { price, cap: FOUNDING_LIFETIME_CAP })}
      </span>
      <a href="#lifetime">{t("See the offer")}</a>
    </p>
  );
}
