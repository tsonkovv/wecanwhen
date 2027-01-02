/** One-time Stripe setup (WCW-124): idempotent, ladder only, lifetime behind legal OK. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LADDER_KEYS,
  runStripeSetup,
  sameToken,
  setupPage,
  WEBHOOK_EVENTS,
  type ExistingPrice,
  type NewPrice,
  type SetupStripe,
} from "../functions/_shared/stripeSetup";
import { GIFT_PRICES, LIFETIME_PRICES, PRO_PRICES } from "../functions/_shared/billing";

const catalogue = { pro: PRO_PRICES, lifetime: LIFETIME_PRICES };

const URL_OK = "https://example.supabase.co/functions/v1/stripe-webhook";

function fake(livemode = true) {
  const prices: ExistingPrice[] = [];
  const hooks: { id: string; url: string; events: readonly string[] }[] = [];
  let product: string | null = null;
  const created: NewPrice[] = [];
  const api: SetupStripe = {
    livemode,
    listPrices: async (keys) => prices.filter((p) => keys.includes(p.lookupKey)),
    findProduct: async () => product,
    createProduct: async () => (product = "prod_1"),
    createPrice: async (p) => {
      created.push(p);
      const id = `price_${prices.length + 1}`;
      prices.push({ id, lookupKey: p.lookupKey, unitAmount: p.unitAmount, currency: p.currency, interval: p.interval, productId: p.productId });
      return id;
    },
    configurePortal: async () => "bpc_1",
    findWebhook: async (url) => hooks.find((h) => h.url === url)?.id ?? null,
    updateWebhook: async (id, events) => {
      hooks.find((h) => h.id === id)!.events = events;
    },
    createWebhook: async (url, events) => {
      hooks.push({ id: "we_1", url, events });
      return { id: "we_1", secret: "whsec_example" };
    },
  };
  return { api, prices, hooks, created };
}

describe("runStripeSetup", () => {
  it("creates the ladder prices, portal and webhook, and shows the secret once", async () => {
    const f = fake();
    const r = await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: false, catalogue });
    expect(r.livemode).toBe(true);
    expect(r.prices.map((p) => p.lookupKey)).toEqual(LADDER_KEYS);
    expect(r.prices.every((p) => p.state === "created")).toBe(true);
    const byKey = Object.fromEntries(f.created.map((p) => [p.lookupKey, p]));
    expect(byKey.wcw_pro_monthly_v2_eur).toMatchObject({ currency: "eur", unitAmount: 699, interval: "month" });
    expect(byKey.wcw_pro_annual_v2_eur).toMatchObject({ currency: "eur", unitAmount: 5999, interval: "year" });
    expect(byKey.wcw_pro_annual_eur).toMatchObject({ currency: "eur", unitAmount: 3999, interval: "year" });
    expect(byKey.wcw_pro_monthly_v2_czk).toMatchObject({ currency: "czk", unitAmount: 13900, interval: "month" });
    expect(byKey.wcw_pro_annual_v2_czk).toMatchObject({ currency: "czk", unitAmount: 119000, interval: "year" });
    expect(byKey.wcw_pro_annual_czk).toMatchObject({ currency: "czk", unitAmount: 79900, interval: "year" });
    expect(byKey.wcw_pro_monthly_v2_usd).toMatchObject({ currency: "usd", unitAmount: 699, interval: "month" });
    expect(byKey.wcw_pro_annual_v2_usd).toMatchObject({ currency: "usd", unitAmount: 5999, interval: "year" });
    expect(byKey.wcw_pro_annual_usd).toMatchObject({ currency: "usd", unitAmount: 3999, interval: "year" });
    expect(f.created.some((p) => p.lookupKey.includes("lifetime"))).toBe(false);
    expect(f.created.some((p) => p.lookupKey === "wcw_pro_monthly_eur")).toBe(false);
    expect(r.webhook).toEqual({ id: "we_1", state: "created", secret: "whsec_example" });
    expect(f.hooks[0].events).toContain("charge.refunded");
    expect(setupPage(r)).toContain("whsec_example");
    expect(setupPage(r)).toContain("LIVE mode");
  });

  it("is idempotent: a second run creates nothing and never shows a secret", async () => {
    const f = fake();
    await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: false, catalogue });
    const n = f.created.length;
    const r = await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: false, catalogue });
    expect(f.created.length).toBe(n);
    expect(r.prices.every((p) => p.state === "exists")).toBe(true);
    expect(r.webhook.state).toBe("exists");
    expect(r.webhook.secret).toBeUndefined();
    expect(setupPage(r)).not.toContain("whsec_");
  });

  it("creates one-time lifetime prices only with the legal OK", async () => {
    const f = fake();
    await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: true, catalogue });
    const life = f.created.filter((p) => p.lookupKey.includes("lifetime"));
    expect(life).toHaveLength(6);
    expect(life.every((p) => p.interval === null)).toBe(true);
    const amount = (k: string) => life.find((p) => p.lookupKey === k)?.unitAmount;
    expect(amount("wcw_pro_lifetime_eur")).toBe(14900);
    expect(amount("wcw_pro_lifetime_czk")).toBe(299000);
    expect(amount("wcw_pro_lifetime_usd")).toBe(14900);
    // WCW-D89 early-bird: first 100 places
    expect(amount("wcw_pro_lifetime_early_eur")).toBe(9900);
    expect(amount("wcw_pro_lifetime_early_czk")).toBe(199000);
    expect(amount("wcw_pro_lifetime_early_usd")).toBe(9900);
  });

  it("creates one-time gift-year prices only with the gift OK (WCW-165)", async () => {
    const off = fake();
    await runStripeSetup(off.api, { webhookUrl: URL_OK, lifetime: true, catalogue: { ...catalogue, gift: GIFT_PRICES } });
    expect(off.created.some((p) => p.lookupKey.startsWith("wcw_gift_"))).toBe(false);
    const f = fake();
    await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: false, gifts: true, catalogue: { ...catalogue, gift: GIFT_PRICES } });
    const gift = f.created.filter((p) => p.lookupKey.startsWith("wcw_gift_"));
    expect(gift.map((p) => [p.lookupKey, p.unitAmount, p.currency, p.interval])).toEqual([
      ["wcw_gift_year_eur", 3999, "eur", null],
      ["wcw_gift_year_czk", 79900, "czk", null],
      ["wcw_gift_year_usd", 3999, "usd", null],
    ]);
    await expect(runStripeSetup(fake().api, { webhookUrl: URL_OK, lifetime: false, gifts: true, catalogue })).rejects.toThrow(/gift prices/);
  });

  it("flags a price that exists with a different amount instead of selling it", async () => {
    const f = fake();
    f.prices.push({ id: "price_old", lookupKey: "wcw_pro_monthly_v2_eur", unitAmount: 499, currency: "eur", interval: "month", productId: "prod_1" });
    const r = await runStripeSetup(f.api, { webhookUrl: URL_OK, lifetime: false, catalogue });
    expect(r.prices.find((p) => p.lookupKey === "wcw_pro_monthly_v2_eur")?.state).toBe("mismatch");
    expect(r.problems).toHaveLength(1);
    expect(setupPage(r)).toContain("FIX BEFORE SELLING");
  });

  it("refuses a webhook URL that is not the project's stripe-webhook", async () => {
    await expect(runStripeSetup(fake().api, { webhookUrl: "http://evil.test/hook", lifetime: false, catalogue })).rejects.toThrow();
  });
});

it("live and test setup ask Stripe for the same events, the money leaving in a dispute among them (WCW-272)", () => {
  const script = readFileSync("scripts/stripe-setup-test.mjs", "utf8");
  const events = [.../const EVENTS = \[([^\]]*)\]/.exec(script)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  expect(events).toEqual([...WEBHOOK_EVENTS]);
  expect(events).toContain("charge.dispute.funds_withdrawn");
});

describe("sameToken", () => {
  it("matches only the exact token", () => {
    expect(sameToken("a".repeat(40), "a".repeat(40))).toBe(true);
    expect(sameToken("a".repeat(40), "a".repeat(39) + "b")).toBe(false);
    expect(sameToken("", "")).toBe(false);
    expect(sameToken("abc", "abcd")).toBe(false);
  });
});
