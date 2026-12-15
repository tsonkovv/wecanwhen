"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { billingEnv } from "@/lib/billing";

/**
 * Approved Pro prices (WCW-D34): €4.99 / 99 Kč monthly, €39.99 / 799 Kč yearly,
 * per shared space the sponsor chooses (WCW-D22). Lists only Pro features that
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
        <span className="lp-save">Save 33%</span>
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
            {annual ? "€39.99" : "€4.99"}
            <small>{annual ? "/ year" : "/ month"}</small>
          </p>
          <p className="lp-muted lp-price-note">{annual ? "799 Kč / year · ≈ €3.33 / month" : "99 Kč / month · or €39.99 / year"} · per shared space</p>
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
