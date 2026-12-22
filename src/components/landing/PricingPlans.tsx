"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { billingEnv } from "@/lib/billing";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";
import { FOUNDING_ANNUAL_CAP, LADDER_PRICES, type LadderCurrency, type LadderPlan } from "@/lib/domain/priceLadder";
import { SITE_LANG_INFO, sitePrice } from "@/lib/site/t";
import { useSiteT } from "./SiteLang";
import { endsLabel, LifetimeTicket } from "./LifetimeTicket";
import { useLifetimeOffer, useSiteCurrency } from "./useLifetimeOffer";
import { notePlanPick, usePricingSeen } from "./planPick";
import { proHref } from "@/lib/domain/planIntent";
import { giftsOn } from "@/lib/gift";

/**
 * Pro prices from the D86 ladder (founder 2026-12-16, src/lib/domain/priceLadder.ts):
 * €6.99 / 139 Kč monthly, €59.99 / 1,190 Kč yearly, and the founding yearly
 * €39.99 / 799 Kč for the first groups, and the founding lifetime ticket under
 * both plans (Plamen 2026-12-16, terms approved in PR 257). Per shared space the sponsor chooses (WCW-D22). Lists only Pro features that
 * are built (T-046). Every shared space can try Pro free for 7 days, no card
 * (WCW-D73); buying says "coming soon" until billing is switched on
 * (NEXT_PUBLIC_BILLING_ENABLED). Currency (WCW-D89): Czech leads with koruna, a
 * EU visitor with euro (WCW-D97 widened D89's euro area to the whole EU), everyone
 * else with dollars. One currency per visitor, never two (site brief 2026-12-19).
 */
/** Free limits as the page states them, straight from PLAN_LIMITS (WCW-D71): one source for every number. */
const FREE = { spaces: PLAN_LIMITS.free.ownedSharedSpaces, big: PLAN_LIMITS.free.membersPerSharedSpace, small: PLAN_LIMITS.free.smallSpaceMembers };

/** Founding yearly per month, rounded up so it never reads cheaper than it is: €3.34, 67 Kč. */
export function foundingMonthly(c: LadderCurrency): number {
  const m = LADDER_PRICES[c].foundingAnnual / 12;
  return c === "CZK" ? Math.ceil(m) : Math.ceil(m * 100) / 100;
}

/** Founding yearly against the regular yearly price: €20, $20, 391 Kč. */
export function foundingSaving(c: LadderCurrency): number {
  const l = LADDER_PRICES[c];
  return Math.round((l.annual - l.foundingAnnual) * 100) / 100;
}

export function PricingPlans() {
  const { lang, t } = useSiteT();
  const [annual, setAnnual] = useState(true);
  const onSale = billingEnv().enabled;
  // The page is prerendered per language; the browser's region refines it after load.
  const main = useSiteCurrency(lang);
  const life = useLifetimeOffer(main);
  const p = (c: LadderCurrency, plan: LadderPlan) => sitePrice(lang, c, LADDER_PRICES[c][plan]);
  const ends = endsLabel(lang);
  const cap = new Intl.NumberFormat(SITE_LANG_INFO[lang].tag).format(FOUNDING_ANNUAL_CAP);
  const seen = usePricingSeen();
  return (
    <div ref={seen} className="lp-pricing-wrap">
      <div className="lp-toggle" role="group" aria-label={t("Billing period")}>
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>{t("Monthly")}</button>
        {/* No saving badge (Website v2, Plamen 2026-12-19: "no -28%"); the two prices speak for themselves. */}
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>{t("Annual")}</button>
      </div>
      <div className="lp-pricing">
        <article className="lp-plan">
          <h3>{t("Free")} <span className="lp-plan-tag">{t("Together")}</span></h3>
          <p className="lp-price">{sitePrice(lang, main, 0)}<small>{t("/ forever")}</small></p>
          {/* WCW-D71: 2 owned shared spaces, one of up to 4 people and one of up to 2 (6 in all).
              The pricing dispatch (2026-12-19) said "2 shared spaces up to 4": the second holds 2, so both sizes are named. */}
          <p className="lp-free-line">{t("{spaces} shared spaces: one for up to {big} people, one for {small}. Free forever.", FREE)}</p>
          <ul>
            <li>{t("Shared calendar & Find time")}</li>
            <li>{t("Paint your shifts on the calendar")}</li>
            <li>{t("Polls & plans, with who’s in")}</li>
            <li>{t("Shopping lists, to-dos, chores & notes")}</li>
            <li>{t("Expense splitting, by item too")}</li>
            <li>{t("Photo of the day")}</li>
          </ul>
          <Link href="/app" className="lp-btn" onClick={() => notePlanPick("free")}>{t("Start free")} <Icon name="arrowRight" size={18} /></Link>
        </article>
        <article className="lp-plan lp-plan-pro">
          <h3><span className="lp-plan-mark"><Icon name="star" size={16} /></span> Pro <span className="lp-plan-tag">{t("Together, handled")}</span> {!onSale && <span className="lp-soon">{t("7 days free")}</span>}</h3>
          <p className="lp-price">
            {annual ? p(main, "annual") : p(main, "monthly")}
            <small>{annual ? t("/ year") : t("/ month")}</small>
          </p>
          {/* One currency per visitor (WCW-D97): no second price line. */}
          <p className="lp-muted lp-price-note">
            {annual ? t("per shared space") : <>{t("or {year} / year", { year: p(main, "annual") })} · {t("per shared space")}</>}
          </p>
          {/* Pricing dispatch 2026-12-19: founding yearly with its monthly equivalent and the
              saving in money against the regular yearly price (no percentage badge). */}
          <p className="lp-founding">
            <b>{t("Founding yearly: {price} / year", { price: p(main, "foundingAnnual") })}</b>
            {" "}{t("(about {month} / month). Save {save} a year.", { month: sitePrice(lang, main, foundingMonthly(main)), save: sitePrice(lang, main, foundingSaving(main)) })}
            {" "}{t("Kept while you stay subscribed. For the first {cap} groups, until {date}.", { cap, date: ends })}
          </p>
          {life.open && (
            <a href="#lifetime" className="lp-life-link">{t("Or pay once: {price} for life", { price: sitePrice(lang, main, life.amount) })}</a>
          )}
          <ul>
            <li>{t("Up to {pro} people, and it doesn’t count toward your {spaces} free spaces", { pro: PLAN_LIMITS.pro.membersPerSharedSpace, spaces: FREE.spaces })}</li>
            <li>{t("Day by day: the hour you’re all free, nights included")}</li>
            <li>{t("To-dos with a time, place, notes or just for you")}</li>
            <li>{t("A shared monthly budget that updates live")}</li>
            <li>{t("Arrange Today your way")}</li>
            <li>{t("More alerts: to-dos, free together, shopping, your own quiet hours")}</li>
          </ul>
          {/* Who pays (WCW-D22). Cancel effect per the terms: nobody is removed, nothing is deleted. */}
          <p className="lp-who-pays">{t("One person pays, everyone in the space gets Pro. Cancel anytime; your data and Free features stay.")}</p>
          <p className="lp-muted">{t("Try it free for 7 days in any shared space. No card, nothing to cancel, and you keep everything you made.")}</p>
          <p className="lp-muted">{onSale ? t("Renews automatically until you cancel. Cancel any time; Pro stays on until the period ends.") : t("Buying Pro opens soon.")}</p>
          <p className="lp-muted lp-refund"><Link href="/terms#withdrawal">{t("Refund and withdrawal terms")}</Link></p>
          {/* WCW-184: the plan picked here travels through sign-up to checkout (?plan=, domain/planIntent.ts). */}
          <Link href={proHref(annual ? "annual" : "monthly")} className="lp-btn lp-btn-pro" onClick={() => notePlanPick(annual ? "annual" : "monthly")}>
            {annual ? t("Get Pro yearly") : t("Get Pro monthly")} <Icon name="arrowRight" size={18} />
          </Link>
        </article>
        <LifetimeTicket currency={main} />
        {/* WCW-214: Gift Pro from the homepage. Follows the gift switch (NEXT_PUBLIC_GIFTS), so it never leads to a gift nobody can buy. */}
        {giftsOn() && (
          <aside className="lp-gift" aria-labelledby="lp-gift-title">
            <div>
              <h3 id="lp-gift-title">{t("Give Pro")}</h3>
              <p>{t("Gift a year of time together. You pay once; they pick their shared space, and everyone in it gets Pro. Nothing renews, nothing to cancel.")}</p>
            </div>
            <Link href="/app/gift" className="lp-btn">{t("Give Pro as a gift")} <Icon name="arrowRight" size={18} /></Link>
          </aside>
        )}
      </div>
    </div>
  );
}
