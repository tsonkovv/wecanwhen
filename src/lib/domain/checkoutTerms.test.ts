import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkoutTerms, QUOTE } from "./checkoutTerms";

/** /terms as text: tags and JSX spacing removed, entities and the brand filled in, spaces collapsed. */
function termsText(): string {
  const src = readFileSync(join(__dirname, "../../app/terms/page.tsx"), "utf8");
  return src
    .replace(/\{BRAND\.name\}/g, "WeCanWhen")
    .replace(/\{mail\}/g, "support@wecanwhen.app")
    .replace(/&apos;/g, "’")
    .replace(/'/g, "’")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

describe("checkout quotes /terms word for word (WCW-184, PR 336)", () => {
  const terms = termsText();
  for (const [name, q] of Object.entries(QUOTE)) {
    // A quote may stop before a closing "(see the sections below)", never anywhere else.
    it(`${name} is on /terms`, () => expect(terms).toContain(q.replace(/\.$/, "")));
  }

  it("only the renewal-refund sentence is cut, and only before its pointer", () => {
    for (const q of Object.values(QUOTE)) {
      if (!terms.includes(q)) expect(terms).toContain(`${q.slice(0, -1)} (see the sections below).`);
    }
  });

  it("lifetime has no renewal or cancel promise; subscriptions do", () => {
    const life = checkoutTerms("lifetime").flatMap((r) => r.quotes);
    expect(life).toContain(QUOTE.lifetimeRefund);
    expect(life).not.toContain(QUOTE.renews);
    expect(life).not.toContain(QUOTE.withdrawKeep);
    const monthly = checkoutTerms("monthly").flatMap((r) => r.quotes);
    expect(monthly).toEqual(expect.arrayContaining([QUOTE.renews, QUOTE.cancel, QUOTE.withdraw, QUOTE.renewalRefund]));
    expect(monthly).not.toContain(QUOTE.foundingKept);
  });

  it("the founding yearly price says it is kept only while subscribed", () => {
    expect(checkoutTerms("annual", true).flatMap((r) => r.quotes)).toContain(QUOTE.foundingKept);
    expect(checkoutTerms("annual", false).flatMap((r) => r.quotes)).not.toContain(QUOTE.foundingKept);
  });
});
