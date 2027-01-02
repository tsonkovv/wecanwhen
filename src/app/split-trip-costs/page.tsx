import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { intentMeta } from "@/lib/intentPages";
import { LegalPage } from "@/components/landing/LegalPage";
import { SearchPageJsonLd } from "@/components/landing/JsonLd";
import { CostsCard } from "@/components/landing/AppCards";
import { PageView } from "@/components/growth/PageView";

// WCW-080: search intent page for group trip planning and splitting trip costs. indexed since 2026-12-16 (WCW-D78 approved).
export const metadata = intentMeta(
  "/split-trip-costs",
  "Split trip costs with friends, free",
  "Agree on dates, see who’s coming and split the costs between the people who went. Balances show who owes whom. Free for up to 4 people, no ads.",
);

export default function SplitTripCosts() {
  return (
    <LegalPage title="A group trip, from “we should go” to who owes what." intro={<>
        <PageView step="page_trips" />
        <SearchPageJsonLd path="/split-trip-costs" metadata={metadata} />
        <p className="lp-lead">
          Group trips usually need three apps: one to agree on dates, a chat to find out who’s actually coming, and
          another to split the bill afterwards. {BRAND.name} keeps the dates, the people and the money together.
        </p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=trip" className="lp-btn">Start a trip</Link>
          <Link href="/t" className="lp-btn lp-btn-ghost">First, find dates</Link>
        </div>
        <div className="lp-intro-pic">
          <CostsCard
            label="Costs of a trip in WeCanWhen: 612 euros in all, you get back 259 euros. Cabin 420, paid by you, split 4 ways. Car 96, paid by Noor. Dinner 96, paid by Eli."
            total="€612" back="You get back €259"
            costs={[{ what: "Cabin", who: "You paid · split 4 ways", amount: "€420" }, { what: "Car", who: "Noor paid · split 4 ways", amount: "€96" }, { what: "Dinner", who: "Eli paid · split 3 ways", amount: "€96" }]}
          />
        </div>
      </>}>
      <section>
        <h2>Dates everyone can do</h2>
        <p>Pass one link round the group. Each person taps when they’re free and sends it on, no account needed, and the last link shows the overlap. If two weekends both work, put them in a poll with a closing date.</p>
      </section>
      <section>
        <h2>Who’s in, for real</h2>
        <p>Everyone answers Going, Maybe or Can’t on the plan itself. Each person answers on their own phone, and the answers show up on everyone’s. The count is there for the person booking, without scrolling back through the chat.</p>
      </section>
      <section>
        <h2>Costs split between the people who went</h2>
        <p>Add the cabin, the car or the dinner and the split starts from the people who said Going. Balances show who owes whom across the whole trip.</p>
      </section>
      <section>
        <h2>A shared list for the packing and the shop</h2>
        <p>One list for what to bring and what to buy, ticked off live as people go.</p>
      </section>
      <section>
        <h2>What it costs</h2>
        <p>Planning, polls, lists and cost splitting are free, with no ads. Pro adds bigger groups and extras; every shared group can try it free for 7 days, no card.</p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=trip" className="lp-btn">Plan our trip</Link>
        </div>
      </section>
    </LegalPage>
  );
}
