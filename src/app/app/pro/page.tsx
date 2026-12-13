import Link from "next/link";
import type { Metadata } from "next";
import { ProOffer } from "@/components/app/ProOffer";

export const metadata: Metadata = { title: "Pro" };

// Only what is built and enforced on the server is listed as included (WCW-010).
const included = ["Up to 25 people in the space (Free: 8)", "Everyone in the space benefits, not just you"];
const planned = ["Advanced shift patterns & availability rules", "Meal plans and pantry", "Detailed budgets & exports"];

export default function ProPage() {
  return (
    <>
      <header className="page-head center">
        <img src="/brand/icon.svg" alt="" width={56} height={56} style={{ margin: "0 auto" }} />
        <h1>WeCanWhen Pro</h1>
        <p className="caption">More room for your people.</p>
      </header>
      <div className="card bg-peri"><strong>Pay for one space, not per person</strong><p style={{ fontSize: 13 }}>Pro applies to one shared space you choose, and everyone in it benefits.</p></div>
      <section className="stack">
        <h2>Included</h2>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20 }}>{included.map((b) => <li key={b}>{b}</li>)}</ul>
        <p className="caption">Planned for Pro later: {planned.join(" · ")}.</p>
      </section>
      <ProOffer />
      <Link href="/app" className="btn secondary block">Back to Today</Link>
    </>
  );
}
