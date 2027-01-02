import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { intentMeta } from "@/lib/intentPages";
import { LegalPage } from "@/components/landing/LegalPage";
import { SearchPageJsonLd } from "@/components/landing/JsonLd";
import { ListCard } from "@/components/landing/AppCards";
import { PageView } from "@/components/growth/PageView";

// WCW-080: search intent page for a shared grocery / shopping list. indexed since 2026-12-16 (WCW-D78 approved).
export const metadata = intentMeta(
  "/shared-grocery-list",
  "A shared grocery list that updates while you shop",
  `One list for the whole home: add from any phone, tick off in the shop, and see what changed while you were away. Free in ${BRAND.name}.`,
);

export default function SharedGroceryList() {
  return (
    <LegalPage title="One grocery list for the whole home." intro={<>
        <PageView step="page_groceries" />
        <SearchPageJsonLd path="/shared-grocery-list" metadata={metadata} />
        <p className="lp-lead">
          The milk is on a note on one phone, the bread is in a chat message, and whoever goes to the shop has neither.
          A shared list fixes that, as long as everyone can add to it in a second.
        </p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=household" className="lp-btn">Start our list</Link>
        </div>
        <div className="lp-intro-pic">
          <ListCard
            label="A shared shopping list in WeCanWhen: oat milk twice, bread added by Jamie, tomatoes ticked off, coffee beans added by Jamie."
            title="Shopping" items={[{ name: "Oat milk", count: "× 2" }, { name: "Bread", more: "Added by Jamie" }, { name: "Tomatoes", done: true }, { name: "Coffee beans", more: "Added by Jamie" }]}
          />
        </div>
      </>}>
      <section>
        <h2>Adding takes a second</h2>
        <p>Anyone in the home adds from their own phone. Things you buy often come back as one-tap suggestions, worked out on your phone from your own list and never sent anywhere.</p>
      </section>
      <section>
        <h2>Live while you shop</h2>
        <p>Tick something off in the shop and it’s gone from everyone’s list. Open the list later and it shows what the others added or bought while you were away, instead of making you spot the difference.</p>
      </section>
      <section>
        <h2>Split the shop</h2>
        <p>Paid for the big weekly shop? Add it as a cost and it splits the way your home splits things, with balances that show who owes whom.</p>
      </section>
      <section>
        <h2>Part of the rest of home life</h2>
        <p>The same space holds chores that rotate, plans, and the free time you share, so the list isn’t one more app to keep in sync.</p>
      </section>
      <section>
        <h2>What it costs</h2>
        <p>Shared lists are free, with no ads. Works in the browser and installs to your Home Screen; no app store needed.</p>
        <div className="lp-cta-row">
          <Link prefetch={false} href="/app?for=household" className="lp-btn">Make our grocery list</Link>
        </div>
      </section>
    </LegalPage>
  );
}
