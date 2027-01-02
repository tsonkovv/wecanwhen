import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { intentMeta } from "@/lib/intentPages";
import { LegalPage } from "@/components/landing/LegalPage";
import { SearchPageJsonLd } from "@/components/landing/JsonLd";
import { EveningCard } from "@/components/landing/AppCards";
import { PageView } from "@/components/growth/PageView";

// WCW-080: search intent page for couples (shared calendar, chores, money). indexed since 2026-12-16 (WCW-D78 approved).
export const metadata = intentMeta(
  "/couples-planner",
  "Shared planner for couples: time, chores, money",
  "See when you’re both free, take turns with chores, share one shopping list and split costs. The core is free, with no ads. The monthly budget is part of Pro.",
);

export default function CouplesPlanner() {
  return (
    <LegalPage title="Life admin for two, without the nagging." intro={<>
        <PageView step="page_couples" />
        <SearchPageJsonLd path="/couples-planner" metadata={metadata} />
        <p className="lp-lead">
          Most couples run their week across a calendar, a chat and memory. Then someone forgets the vet, the evening you
          were both free goes to the laundry, and the money conversation gets awkward. {BRAND.name} puts it in one place
          you both see.
        </p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=couple" className="lp-btn">Start our space</Link>
          <Link href="/t" className="lp-btn lp-btn-ghost">Make a free-time link</Link>
        </div>
        <div className="lp-intro-pic">
          <EveningCard />
        </div>
      </>}>
      <section>
        <h2>When you’re both actually free</h2>
        <p>Mark your free and busy times, or import your work calendar (only the times are read, never the titles). Today shows the next time you’re both off, so an evening together is planned, not left over. Different shifts? Paint your rota onto the month in a few taps.</p>
      </section>
      <section>
        <h2>Chores that take turns</h2>
        <p>Add a chore once, say who does it and how often, and it rotates between you. Finished ones are ticked off for both of you to see.</p>
      </section>
      <section>
        <h2>Shopping you both add to</h2>
        <p>One list that updates live, with the things you buy often a tap away.</p>
      </section>
      <section>
        <h2>Money that stays fair</h2>
        <p>Add what each of you paid and see the balance. Set a monthly budget for the home and watch it against your usual month.</p>
      </section>
      <section>
        <h2>Private by default</h2>
        <p>Only the two of you see your space. No ads, ever. Data is kept in the EU, and you can download it or delete your account yourself.</p>
      </section>
      <section>
        <h2>What it costs</h2>
        <p>Planning, chores, lists and cost splitting are free. Pro adds extras like the monthly budget and detailed to-dos; your space can try it free for 7 days, no card.</p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=couple" className="lp-btn">Plan our week</Link>
        </div>
      </section>
    </LegalPage>
  );
}
