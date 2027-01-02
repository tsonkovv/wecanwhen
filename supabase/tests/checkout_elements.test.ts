/** In-page payment (WCW-130): the checkout function hands out a client secret only when asked; hosted stays the default. */
import { describe, expect, it } from "vitest";
import {
  checkoutHandler,
  parseCheckoutBody,
  type BillingConfig,
  type BillingStore,
  type CheckoutSessionParams,
  type StripeGateway,
  type UserScope,
} from "../functions/_shared/billing";

const SPACE = "11111111-2222-4333-8444-555555555555";
const USER = "99999999-8888-4777-8666-555555555555";
const config: BillingConfig = { appOrigin: "https://wecanwhen.test", liveMode: false };

function setup() {
  const calls: { p: CheckoutSessionParams; key: string }[] = [];
  const stripe = {
    priceIdForLookupKey: async () => "price_1",
    createCustomer: async () => "cus_1",
    subscriptionsOf: async () => [],
    createCheckoutSession: async (p: CheckoutSessionParams, key: string) => {
      calls.push({ p, key });
      return { id: "cs_test_a1", ...(p.ui === "elements" ? { clientSecret: "cs_test_a1_secret_b2" } : { url: "https://checkout.stripe.com/c/pay/cs_test_a1" }) };
    },
    checkoutSessionsOf: async () => [],
  } as unknown as StripeGateway;
  const store = {
    getCustomer: async () => "cus_1",
    linkCustomer: async (_u: string, c: string) => c,
    foundingStatus: async () => ({ annual_open: true, lifetime_open: false, annual_sold: 0, lifetime_sold: 0 }),
  } as unknown as BillingStore;
  const userScope = async (): Promise<UserScope> => ({
    userId: USER,
    giftEligibility: async () => ({ user_id: USER }),
    checkoutEligibility: async () => ({ user_id: USER, space_id: SPACE, space_name: "Home" }),
  });
  const handler = checkoutHandler({ store, stripe, config, userScope, now: () => new Date("2026-12-16T12:00:00Z") });
  const post = async (body: unknown) => {
    const res = await handler(new Request("https://fn.test/billing-checkout", {
      method: "POST",
      headers: { authorization: "Bearer jwt", "content-type": "application/json", origin: "https://wecanwhen.test" },
      body: JSON.stringify(body),
    }));
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { calls, post };
}

describe("in-page checkout (WCW-130)", () => {
  it("hosted Checkout stays the default", async () => {
    const { calls, post } = setup();
    const r = await post({ space_id: SPACE, plan: "monthly", currency: "EUR" });
    expect(r).toEqual({ status: 200, body: { url: "https://checkout.stripe.com/c/pay/cs_test_a1" } });
    expect(calls[0].p.ui).toBeUndefined();
    expect(calls[0].p.successUrl).toBe(`https://wecanwhen.test/app/pro?checkout=success&space=${SPACE}`);
  });

  it("ui elements returns a client secret and a return URL with the session id", async () => {
    const { calls, post } = setup();
    const r = await post({ space_id: SPACE, plan: "monthly", currency: "EUR", ui: "elements" });
    expect(r).toEqual({ status: 200, body: { client_secret: "cs_test_a1_secret_b2" } });
    expect(calls[0].p.ui).toBe("elements");
    expect(calls[0].p.returnUrl).toBe(`https://wecanwhen.test/app/pro?checkout=success&space=${SPACE}&session_id={CHECKOUT_SESSION_ID}`);
    // never shares an idempotency key with a hosted session made in the same minute
    await post({ space_id: SPACE, plan: "monthly", currency: "EUR" });
    expect(calls[0].key).not.toBe(calls[1].key);
  });

  it("rejects an unknown checkout type", () => {
    expect(() => parseCheckoutBody({ space_id: SPACE, plan: "monthly", currency: "EUR", ui: "embedded" })).toThrow(/Unknown checkout type/);
    expect(parseCheckoutBody({ space_id: SPACE, plan: "monthly", currency: "EUR" }).ui).toBe("hosted");
  });
});
