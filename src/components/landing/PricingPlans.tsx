"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { OpenAppLink } from "./OpenAppLink";

/**
 * EU price hypothesis from PRODUCT-CONTRACT.md (WCW-D08, not final).
 * Pro is not on sale: shown as "coming later". Pro applies to one shared space
 * the sponsor chooses (contract), so copy says "per space", not "unlimited spaces".
 */
export function PricingPlans() {
  const [annual, setAnnual] = useState(true);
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
            <li>Up to 8 people per space</li>
            <li>Shared calendar & Find time</li>
            <li>Shopping lists, tasks & notes</li>
            <li>Polls & plans</li>
            <li>Basic expense splitting</li>
          </ul>
          <OpenAppLink className="lp-btn" fresh="Start free" />
        </article>
        <article className="lp-plan lp-plan-pro">
          <h3><span className="lp-plan-mark"><Icon name="star" size={16} /></span> Pro <span className="lp-soon">Coming later</span></h3>
          <p className="lp-price">
            {annual ? "€39.99" : "€4.99"}
            <small>{annual ? "/ year" : "/ month"}</small>
          </p>
          <p className="lp-muted lp-price-note">{annual ? "≈ €3.33 / month · 7-day trial if eligible" : "or €39.99 / year"} · per shared space</p>
          <ul>
            <li>Up to 25 people in the space</li>
            <li>Advanced shift patterns & availability</li>
            <li>Meal planning & recipes</li>
            <li>Detailed expense reports</li>
            <li>Trip planning & packing lists</li>
            <li>Everyone in the space benefits</li>
          </ul>
          <p className="lp-muted">Not on sale yet. Planned pricing, may change.</p>
        </article>
      </div>
    </>
  );
}
