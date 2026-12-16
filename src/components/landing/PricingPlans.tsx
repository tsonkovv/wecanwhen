"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { billingEnv } from "@/lib/billing";
import { FOUNDING_ENDS, priceLabel, yearlySavingPct } from "@/lib/domain/priceLadder";

const foundingEnds = new Date(`${FOUNDING_ENDS}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Pro prices from the D86 ladder (founder 2026-12-16, src/lib/domain/priceLadder.ts):
 * €6.99 / 139 Kč monthly, €59.99 / 1,190 Kč yearly, and the founding yearly
 * €39.99 / 799 Kč for the first groups. The lifetime pass stays off the site until
 * Plamen OKs its terms. Per shared space the sponsor chooses (WCW-D22). Lists only Pro features that
 * are built (T-046). Every shared space can try Pro free for 7 days, no card
 * (WCW-D73); buying says "coming soon" until billing is switched on
 * (NEXT_PUBLIC_BILLING_ENABLED).
 */
export function PricingPlans() {
  const [annual, setAnnual] = useState(true);
  const onSale = billingEnv().enabled;
  return (
    <>
      <div className="lp-toggle" role="group" aria-label="Billing period">
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly</button>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>Annual</button>
        <span className="lp-save">Save {yearlySavingPct("EUR")}%</span>
      </div>
      <div className="lp-pricing">
        <article className="lp-plan">
          <h3>Free</h3>
          <p className="lp-price">€0<small>/ forever</small></p>
          <ul>
            <li>Your personal space + 2 shared spaces</li>
            <li>One space of up to 4 people, one of up to 2</li>
            <li>Shared calendar & Find time</li>
            <li>Paint your shifts on the calendar</li>
            <li>Polls & plans, with who’s in</li>
            <li>Shopping lists, to-dos, chores & notes</li>
            <li>Expense splitting, by item too</li>
            <li>Photo of the day</li>
          </ul>
          <Link href="/app" className="lp-btn">Start free <Icon name="arrowRight" size={18} /></Link>
        </article>
        <article className="lp-plan lp-plan-pro">
          <h3><span className="lp-plan-mark"><Icon name="star" size={16} /></span> Pro {!onSale && <span className="lp-soon">7 days free</span>}</h3>
          <p className="lp-price">
            {annual ? priceLabel("EUR", "annual") : priceLabel("EUR", "monthly")}
            <small>{annual ? "/ year" : "/ month"}</small>
          </p>
          <p className="lp-muted lp-price-note">{annual ? `${priceLabel("CZK", "annual")} / year` : `${priceLabel("CZK", "monthly")} / month · or ${priceLabel("EUR", "annual")} / year`} · per shared space</p>
          <p className="lp-founding"><b>Founding price {priceLabel("EUR", "foundingAnnual")} / year</b>, kept while you stay subscribed. For the first 1,000 groups, until {foundingEnds}.</p>
          <ul>
            <li>Up to 8 people, and it doesn’t count toward your 2 free spaces</li>
            <li>Day by day: the hour you’re all free, nights included</li>
            <li>To-dos with a time, place, notes or just for you</li>
            <li>A shared monthly budget that updates live</li>
            <li>Arrange Today your way</li>
            <li>More alerts: to-dos, free together, shopping, your own quiet hours</li>
            <li>Everyone in the space gets it</li>
          </ul>
          <p className="lp-muted">Try it free for 7 days in any shared space. No card, nothing to cancel, and you keep everything you made.</p>
          <p className="lp-muted">{onSale ? "Renews automatically until you cancel. Cancel any time; Pro stays on until the period ends." : "Buying Pro opens soon."}</p>
        </article>
      </div>
    </>
  );
}
