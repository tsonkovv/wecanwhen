"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { billingEnv } from "@/lib/billing";
import { FOUNDING_ANNUAL_CAP, LADDER_PRICES, yearlySavingPct, type LadderCurrency, type LadderPlan } from "@/lib/domain/priceLadder";
import { SITE_LANG_INFO, sitePrice } from "@/lib/site/t";
import { useSiteT } from "./SiteLang";
import { endsLabel, LifetimeTicket } from "./LifetimeTicket";
import { useLifetimeOffer, useSiteCurrency } from "./useLifetimeOffer";

/**
 * Pro prices from the D86 ladder (founder 2026-12-16, src/lib/domain/priceLadder.ts):
 * €6.99 / 139 Kč monthly, €59.99 / 1,190 Kč yearly, and the founding yearly
 * €39.99 / 799 Kč for the first groups, and the founding lifetime ticket under
 * both plans (Plamen 2026-12-16, terms approved in PR 257). Per shared space the sponsor chooses (WCW-D22). Lists only Pro features that
 * are built (T-046). Every shared space can try Pro free for 7 days, no card
 * (WCW-D73); buying says "coming soon" until billing is switched on
 * (NEXT_PUBLIC_BILLING_ENABLED). Currency (WCW-D89): Czech leads with koruna, a
 * EU visitor with euro (WCW-D96 widened D89's euro area to the whole EU), everyone
 * else with dollars. One currency per visitor, never two (site brief 2026-12-19).
 */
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
  return (
    <>
      <div className="lp-toggle" role="group" aria-label={t("Billing period")}>
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>{t("Monthly")}</button>
        {/* The saving belongs to Annual (site brief 2026-12-19: no stray badge). True maths: yearly against 12 monthly payments, rounded down (59.99 vs 83.88 = 28%). */}
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>{t("Annual")} <span className="lp-save">{t("Save {pct}%", { pct: yearlySavingPct(main) })}</span></button>
      </div>
      <div className="lp-pricing">
        <article className="lp-plan">
          <h3>{t("Free")}</h3>
          <p className="lp-price">{sitePrice(lang, main, 0)}<small>{t("/ forever")}</small></p>
          {/* WCW-D71: 2 owned shared spaces, one of up to 4 people and one of up to 2 (6 in all). */}
          <p className="lp-free-line">{t("2 shared spaces · 6 people · free forever")}</p>
          <ul>
            <li>{t("Shared calendar & Find time")}</li>
            <li>{t("Paint your shifts on the calendar")}</li>
            <li>{t("Polls & plans, with who’s in")}</li>
            <li>{t("Shopping lists, to-dos, chores & notes")}</li>
            <li>{t("Expense splitting, by item too")}</li>
            <li>{t("Photo of the day")}</li>
          </ul>
          <Link href="/app" className="lp-btn">{t("Start free")} <Icon name="arrowRight" size={18} /></Link>
        </article>
        <article className="lp-plan lp-plan-pro">
          <h3><span className="lp-plan-mark"><Icon name="star" size={16} /></span> Pro {!onSale && <span className="lp-soon">{t("7 days free")}</span>}</h3>
          <p className="lp-price">
            {annual ? p(main, "annual") : p(main, "monthly")}
            <small>{annual ? t("/ year") : t("/ month")}</small>
          </p>
          {/* One currency per visitor (WCW-D96): no second price line. */}
          <p className="lp-muted lp-price-note">
            {annual ? t("per shared space") : <>{t("or {year} / year", { year: p(main, "annual") })} · {t("per shared space")}</>}
          </p>
          <p className="lp-founding">
            <b>{t("Founding price {price} / year", { price: p(main, "foundingAnnual") })}</b>
            {", "}{t("kept while you stay subscribed. For the first {cap} groups, until {date}.", { cap, date: ends })}
          </p>
          {life.open && (
            <a href="#lifetime" className="lp-life-link">{t("Or pay once: {price} for life", { price: sitePrice(lang, main, life.amount) })}</a>
          )}
          <ul>
            <li>{t("Up to 8 people, and it doesn’t count toward your 2 free spaces")}</li>
            <li>{t("Day by day: the hour you’re all free, nights included")}</li>
            <li>{t("To-dos with a time, place, notes or just for you")}</li>
            <li>{t("A shared monthly budget that updates live")}</li>
            <li>{t("Arrange Today your way")}</li>
            <li>{t("More alerts: to-dos, free together, shopping, your own quiet hours")}</li>
            <li>{t("Everyone in the space gets it")}</li>
          </ul>
          <p className="lp-muted">{t("Try it free for 7 days in any shared space. No card, nothing to cancel, and you keep everything you made.")}</p>
          <p className="lp-muted">{onSale ? t("Renews automatically until you cancel. Cancel any time; Pro stays on until the period ends.") : t("Buying Pro opens soon.")}</p>
          <p className="lp-muted lp-refund"><Link href="/terms#withdrawal">{t("14-day refund terms")}</Link></p>
        </article>
        <LifetimeTicket currency={main} />
      </div>
    </>
  );
}
