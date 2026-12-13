import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pro" };

// EU price hypothesis (PRODUCT-CONTRACT.md). Display only. Stripe checkout is
// server-authoritative and not connected yet (Phase 3, founder approval).
const benefits = ["Advanced shift patterns & availability rules", "Meal plans and pantry", "Detailed budgets & exports", "Up to 25 people in the space"];

export default function ProPage() {
  return (
    <>
      <header className="page-head center">
        <img src="/icons/icon.svg" alt="" width={56} height={56} style={{ margin: "0 auto" }} />
        <h1>WeCanWhen Pro</h1>
        <p className="caption">More time. Less planning.</p>
      </header>
      <div className="card bg-peri"><strong>Pay for one space, not per person</strong><p style={{ fontSize: 13 }}>Pro applies to one shared space you choose, and everyone in it benefits.</p></div>
      <ul className="stack" style={{ margin: 0, paddingLeft: 20 }}>{benefits.map((b) => <li key={b}>{b}</li>)}</ul>
      <div className="card bg-shared stack">
        <div className="row-between"><strong>Annual</strong><strong>€39.99 / year</strong></div>
        <p style={{ fontSize: 13 }}>7-day free trial if eligible.</p>
      </div>
      <div className="card row-between"><strong>Monthly</strong><strong>€4.99 / month</strong></div>
      <button className="btn block" disabled aria-describedby="billing-note">Coming soon</button>
      <p id="billing-note" className="caption">Pro isn’t on sale yet. Everything you use today is free and stays free: shared spaces, Find time, polls, shopping, tasks and splitting costs.</p>
      <Link href="/app" className="btn secondary block">Back to Today</Link>
    </>
  );
}
