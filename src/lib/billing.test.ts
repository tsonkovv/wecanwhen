import { afterEach, describe, expect, it, vi } from "vitest";
import { withdrawalRequestLine, billingEnv, money, visitorCurrency, createCheckout, createElementsCheckout, elementsKeyFrom, isCheckoutClientSecret, createPortal, foundingOffers, paymentProblemCopy, paymentProblems, foundingPrices, linkedPlan, getFoundingStatus, isStripeHostedUrl, proPrices, renewalSentence, trialOfferMoment, sponsoredSpaces, upgradableSpaces, yearlyDeal, type BillingEnv, type FoundingStatus, type SpaceBillingStatus } from "./billing";

const env: BillingEnv = { enabled: true, supabaseUrl: "https://ref.supabase.co", anonKey: "anon" };

describe("billing client", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("only follows Stripe-hosted https URLs", () => {
    expect(isStripeHostedUrl("https://checkout.stripe.com/c/pay/cs_test_1")).toBe(true);
    expect(isStripeHostedUrl("https://billing.stripe.com/p/session/x")).toBe(true);
    expect(isStripeHostedUrl("http://checkout.stripe.com/x")).toBe(false);
    expect(isStripeHostedUrl("https://checkout.stripe.com.evil.test/x")).toBe(false);
    expect(isStripeHostedUrl("javascript:alert(1)")).toBe(false);
    expect(isStripeHostedUrl(undefined)).toBe(false);
  });

  it("sends only space, plan and currency with the user's token", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/cs_test_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const url = await createCheckout(env, "jwt", "space-1", "annual", "CZK");
    expect(url).toBe("https://checkout.stripe.com/c/pay/cs_test_1");
    const [target, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(target).toBe("https://ref.supabase.co/functions/v1/billing-checkout");
    expect(JSON.parse(init.body as string)).toEqual({ space_id: "space-1", plan: "annual", currency: "CZK" });
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer jwt");
  });

  it("in-page payment is off without the switch and a publishable key (WCW-130)", () => {
    expect(elementsKeyFrom(undefined, "pk_live_abc123")).toBeNull();
    expect(elementsKeyFrom("true", undefined)).toBeNull();
    expect(elementsKeyFrom("true", "sk_live_abc123")).toBeNull();
    expect(elementsKeyFrom("true", "rk_live_abc123")).toBeNull();
    expect(elementsKeyFrom("true", " pk_live_abc123 ")).toBe("pk_live_abc123");
    expect(elementsKeyFrom("true", "pk_test_abc123")).toBe("pk_test_abc123");
  });

  it("asks for an in-page session and accepts only a Checkout client secret (WCW-130)", async () => {
    expect(isCheckoutClientSecret("cs_live_a1B2_secret_c3D4")).toBe(true);
    expect(isCheckoutClientSecret("pi_live_a1_secret_b2")).toBe(false);
    expect(isCheckoutClientSecret("https://checkout.stripe.com/c/pay/cs_live_1")).toBe(false);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ client_secret: "cs_test_a1_secret_b2" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await createElementsCheckout(env, "jwt", "space-1", "monthly", "EUR")).toBe("cs_test_a1_secret_b2");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ space_id: "space-1", plan: "monthly", currency: "EUR", ui: "elements" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ url: "https://checkout.stripe.com/c/pay/x" }), { status: 200 })));
    await expect(createElementsCheckout(env, "jwt", "s", "monthly", "EUR")).rejects.toThrow(/could not be opened/);
  });

  it("surfaces the server's reason and refuses non-Stripe redirects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "This space already has Pro" }), { status: 409 })));
    await expect(createCheckout(env, "jwt", "s", "monthly", "EUR")).rejects.toThrow("This space already has Pro");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ url: "https://evil.test" }), { status: 200 })));
    await expect(createPortal(env, "jwt")).rejects.toThrow(/could not be opened/);
  });

  it("never shows a crashed function's raw error, and says nothing was charged (WCW-131)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "WORKER_ERROR", message: "Function exited due to an error (please check logs)" }), { status: 546 })));
    await expect(createCheckout(env, "jwt", "s", "monthly", "CZK")).rejects.toThrow("Payment isn’t available right now. Nothing was charged. Please try again later.");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Load failed"); }));
    await expect(createCheckout(env, "jwt", "s", "monthly", "CZK")).rejects.toThrow(/Couldn’t reach payments/);
  });

  it("states renewal terms plainly", () => {
    const base = { interval: "month" as const, currency: "EUR" as const, unit_amount_minor: 499, current_period_end: "2027-01-13T10:00:00Z", past_due_since: null, revoked: false };
    expect(renewalSentence({ ...base, status: "active", cancel_at_period_end: false })).toBe("Renews on 13 January 2027 for €4.99. Cancel any time before then.");
    expect(renewalSentence({ ...base, status: "active", cancel_at_period_end: true })).toBe("Pro ends on 13 January 2027. You will not be charged again.");
    expect(renewalSentence({ ...base, status: "past_due", cancel_at_period_end: false })).toMatch(/payment failed/);
    expect(renewalSentence(null)).toBeNull();
  });

  it("Update card asks the portal for the card form; Manage billing for its home page (WCW-D117)", async () => {
    const f = vi.fn(async (_u: string, init: RequestInit) => new Response(JSON.stringify({ url: "https://billing.stripe.com/p/session/x", body: init.body }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    await createPortal(env, "jwt", "payment_method_update");
    await createPortal(env, "jwt");
    expect(JSON.parse(f.mock.calls[0][1].body as string)).toEqual({ flow: "payment_method_update" });
    expect(JSON.parse(f.mock.calls[1][1].body as string)).toEqual({});
  });

  it("failed renewals: only spaces whose subscription the server sent (the payer's), past due and not refunded", () => {
    const sub = { interval: "month" as const, currency: "EUR" as const, unit_amount_minor: 499, current_period_end: null, cancel_at_period_end: false, revoked: false };
    const st = (subscription: SpaceBillingStatus["subscription"]): SpaceBillingStatus => ({ space_id: "x", pro: true, member_cap: 8, seats_used: 2, is_sponsor: !!subscription, subscription });
    const status = new Map<string, SpaceBillingStatus>([
      ["a", st({ ...sub, status: "past_due", past_due_since: "2026-12-20T10:00:00Z" })],
      ["b", st({ ...sub, status: "active", past_due_since: null })],
      ["c", st(null)], // a member who doesn't pay gets no details
      ["d", st({ ...sub, status: "past_due", past_due_since: "2026-12-20T10:00:00Z", revoked: true })],
    ]);
    const rows = ["a", "b", "c", "d"].map((id) => ({ id, name: `Space ${id}` }));
    expect(paymentProblems(rows, status)).toEqual([{ spaceId: "a", spaceName: "Space a", pastDueSince: "2026-12-20T10:00:00Z" }]);
  });

  it("failed renewal copy: Pro kept until the end of Stripe's retries, then off until the card goes through", () => {
    const p = { spaceId: "a", spaceName: "Home", pastDueSince: "2026-12-20T10:00:00Z" };
    const since = Date.parse(p.pastDueSince);
    const day = 24 * 60 * 60 * 1000;
    const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
    expect(paymentProblemCopy(p, since + 3 * day, fmt)).toEqual({
      ended: false,
      title: "Your payment for Pro in Home didn’t go through",
      description: "Update your card by 2027-01-03 to keep Pro. Nothing else changes.",
    });
    expect(paymentProblemCopy(p, since + 14 * day, fmt)).toMatchObject({ ended: true, title: "Pro in Home is off because the payment didn’t go through" });
  });
});

describe("billing setup", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the same publishable key as sign-in and stays off without the flag", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", "");
    expect(billingEnv().enabled).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", "true");
    expect(billingEnv()).toEqual({ enabled: true, supabaseUrl: "https://ref.supabase.co", anonKey: "sb_publishable_x" });
  });

  it("never turns on with a secret key or without cloud", () => {
    vi.stubEnv("NEXT_PUBLIC_BILLING_ENABLED", "true");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_nope");
    expect(billingEnv().enabled).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    expect(billingEnv().enabled).toBe(false);
  });

  it("offers only active shared spaces the person runs that are not Pro yet", () => {
    const pro = { pro: true } as SpaceBillingStatus;
    const free = { pro: false } as SpaceBillingStatus;
    const rows = [
      { id: "h", name: "Home", kind: "household", archived: false, role: "owner" },
      { id: "a", name: "Alps trip", kind: "travel", archived: false, role: "admin" },
      { id: "m", name: "Book club", kind: "friends", archived: false, role: "member" },
      { id: "p", name: "Me", kind: "personal", archived: false, role: "owner" },
      { id: "x", name: "Old flat", kind: "household", archived: true, role: "owner" },
      { id: "q", name: "Family", kind: "family", archived: false, role: "owner" },
    ];
    const status = new Map([["h", free], ["q", pro]]);
    expect(upgradableSpaces(rows, status)).toEqual([{ id: "a", name: "Alps trip" }, { id: "h", name: "Home" }]);
  });

  it("lists every space the person pays Pro for (WCW-D120 M2 b: one Pro per space)", () => {
    const paid = { pro: true, is_sponsor: true } as SpaceBillingStatus;
    const someoneElse = { pro: true, is_sponsor: false } as SpaceBillingStatus;
    const ended = { pro: false, is_sponsor: true } as SpaceBillingStatus;
    const rows = [
      { id: "h", name: "Home", kind: "household", archived: false, role: "owner" },
      { id: "c", name: "Climbing", kind: "friends", archived: false, role: "admin" },
      { id: "t", name: "Trip", kind: "travel", archived: false, role: "member" },
      { id: "o", name: "Old", kind: "household", archived: false, role: "owner" },
    ];
    const status = new Map([["h", paid], ["c", paid], ["t", someoneElse], ["o", ended]]);
    expect(sponsoredSpaces(rows, status)).toEqual([{ id: "c", name: "Climbing" }, { id: "h", name: "Home" }]);
    expect(sponsoredSpaces(rows, new Map())).toEqual([]);
  });
});

describe("proPrices (T-061)", () => {
  it("keeps today's prices while the ladder is off", () => {
    expect(proPrices("EUR", false)).toEqual({ monthly: "€4.99", annual: "€39.99" });
    expect(proPrices("CZK", false).annual).toBe("799\u00a0Kč");
  });
  it("reads the ladder when it is on", () => {
    expect(proPrices("EUR", true)).toEqual({ monthly: "€6.99", annual: "€59.99" });
    expect(proPrices("CZK", true)).toEqual({ monthly: "139\u00a0Kč", annual: "1\u00a0190\u00a0Kč" });
  });
});

describe("founding offers (T-061, WCW-121)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const open: FoundingStatus = { ends: "2027-03-31", annual_sold: 10, annual_cap: 1000, annual_open: true, lifetime_sold: 2, lifetime_cap: 300, lifetime_open: true };

  it("shows nothing without the ladder or without the server's count; shipped defaults sell founding yearly only", () => {
    expect(foundingOffers(open, { ladder: false, lifetimeOn: true })).toEqual({ annual: false, lifetime: false });
    expect(foundingOffers(null, { ladder: true, lifetimeOn: true })).toEqual({ annual: false, lifetime: false });
    expect(foundingOffers(open)).toEqual({ annual: true, lifetime: true }); // shipped: ladder on (WCW-124), lifetime on (T-061, WCW-D92)
  });
  it("offers lifetime any time its places are open, once its terms are cleared (WCW-D92)", () => {
    expect(foundingOffers(open, { ladder: true, lifetimeOn: true })).toEqual({ annual: true, lifetime: true });
    expect(foundingOffers(open, { ladder: true, lifetimeOn: false }).lifetime).toBe(false);
    expect(foundingOffers({ ...open, annual_open: false, lifetime_open: false }, { ladder: true, lifetimeOn: true })).toEqual({ annual: false, lifetime: false });
  });
  it("labels founding prices; lifetime is early-bird for the first 100 places (WCW-D89)", () => {
    expect(foundingPrices("EUR", "en")).toEqual({ annual: "€39.99", lifetime: "€99", lifetimeEarly: true, lifetimeLeftAtPrice: 100 });
    expect(foundingPrices("CZK", "en", 99)).toMatchObject({ annual: "799\u00a0Kč", lifetime: "1\u00a0990\u00a0Kč", lifetimeLeftAtPrice: 1 });
    expect(foundingPrices("USD", "en", 100)).toEqual({ annual: "$39.99", lifetime: "$149", lifetimeEarly: false, lifetimeLeftAtPrice: 200 });
  });
  it("says one yearly price, and none before the count is known (WCW-252)", () => {
    expect(yearlyDeal("CZK", null)).toBeNull();
    expect(yearlyDeal("CZK", open, "en")).toEqual({ founding: true, price: "799\u00a0Kč", perMonth: "67\u00a0Kč", saving: "869\u00a0Kč", later: "1\u00a0190\u00a0Kč" });
    expect(yearlyDeal("EUR", open, "en")).toEqual({ founding: true, price: "€39.99", perMonth: "€3.34", saving: "€43.89", later: "€59.99" });
    // The founding places are gone: the regular price, against the same twelve monthly payments.
    expect(yearlyDeal("CZK", { ...open, annual_open: false }, "en")).toEqual({ founding: false, price: "1\u00a0190\u00a0Kč", perMonth: "100\u00a0Kč", saving: "478\u00a0Kč", later: null });
    expect(yearlyDeal("USD", open, "cs")).toMatchObject({ price: "39,99\u00a0$", perMonth: "3,34\u00a0$" });
  });
  it("reads the count as anon, without a bearer token", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify(open), { status: 200 }));
    vi.stubGlobal("fetch", f);
    await expect(getFoundingStatus(env)).resolves.toEqual(open);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ref.supabase.co/rest/v1/rpc/billing_founding_status");
    expect(init.headers).toEqual({ "content-type": "application/json", apikey: "anon" });
  });
  it("renews at the price the sponsor actually pays", () => {
    const base = { status: "active", cancel_at_period_end: false, current_period_end: "2027-01-13T10:00:00Z", past_due_since: null, revoked: false };
    expect(renewalSentence({ ...base, interval: "year", currency: "EUR", unit_amount_minor: 5999 })).toBe("Renews on 13 January 2027 for €59.99. Cancel any time before then.");
    expect(renewalSentence({ ...base, interval: "year", currency: "CZK", unit_amount_minor: 119000 })).toBe("Renews on 13 January 2027 for 1\u00a0190\u00a0Kč. Cancel any time before then.");
    expect(renewalSentence({ ...base, interval: "month", currency: "USD", unit_amount_minor: 699 })).toBe("Renews on 13 January 2027 for $6.99. Cancel any time before then.");
  });
});

describe("linkedPlan (WCW-D92)", () => {
  it("reads the plan a Pro page link asks for and ignores anything else", () => {
    expect(linkedPlan("?plan=lifetime")).toBe("lifetime");
    expect(linkedPlan("?space=s1&plan=monthly&from=chip")).toBe("monthly");
    expect(linkedPlan("?plan=foundingAnnual")).toBeNull();
    expect(linkedPlan("")).toBeNull();
  });
});

describe("trialOfferMoment (T-061)", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const state = (endsInDays: number) => ({ space_id: "s", enabled: true, variant: "trial" as const, trial_days: 7, paid_pro: false, can_start_trial: false, trial: { started_at: "2026-12-10T12:00:00Z", ends_at: new Date(now + endsInDays * 86400000).toISOString(), active: true } });
  it("is the trial-ending moment only in the trial's last two days", () => {
    expect(trialOfferMoment(state(1.5), now)).toBe("trial-ending");
    expect(trialOfferMoment(state(0.2), now)).toBe("trial-ending");
    expect(trialOfferMoment(state(2.5), now)).toBeNull();
    expect(trialOfferMoment(state(-1), now)).toBeNull();
    expect(trialOfferMoment(undefined, now)).toBeNull();
  });
});

describe("prices follow the app language (new-user review)", () => {
  it("writes euros the local way and crowns the Czech way", () => {
    expect(money("EUR", 59.99, "en")).toBe("€59.99");
    expect(money("EUR", 59.99, "cs")).toBe("59,99\u00a0€");
    expect(money("EUR", 149, "pl")).toBe("149\u00a0€");
    expect(money("CZK", 1190, "en")).toBe("1\u00a0190\u00a0Kč");
    expect(money("CZK", 1190, "uk")).toBe("1\u00a0190\u00a0Kč");
    expect(money("USD", 59.99, "en")).toBe("$59.99");
    expect(money("USD", 99, "cs")).toBe("99 $");
  });
  it("opens with the visitor's currency (WCW-D89)", () => {
    expect(visitorCurrency("cs", ["cs-CZ"], null)).toBe("CZK");
    expect(visitorCurrency("en", ["en-CZ"], null)).toBe("CZK");
    expect(visitorCurrency("en", ["en-IE", "en"], null)).toBe("EUR");
    expect(visitorCurrency("en", ["de-AT"], null)).toBe("EUR");
    expect(visitorCurrency("en", ["en-US"], null)).toBe("USD");
    expect(visitorCurrency("en", ["en-GB"], null)).toBe("USD");
    expect(visitorCurrency("en", ["en"], null)).toBe("USD");
    expect(visitorCurrency("pl", ["pl"], null)).toBe("EUR");
    expect(visitorCurrency("pl", ["pl-PL"], null)).toBe("EUR"); // WCW-D97: every EU country sees euro
    expect(visitorCurrency("en", ["en-SE"], null)).toBe("EUR");
    expect(visitorCurrency("uk", ["uk-UA"], null)).toBe("USD");
    expect(visitorCurrency("bg", ["bg-BG"], null)).toBe("EUR");
    // WCW-190 (Plamen's card 2026-12-20): the device time zone comes before the browser locale.
    expect(visitorCurrency("en", ["en-GB"], "Europe/Prague")).toBe("CZK");
    expect(visitorCurrency("en", ["en-US"], "Europe/Berlin")).toBe("EUR");
    expect(visitorCurrency("uk", ["uk-UA"], "Europe/Prague")).toBe("CZK");
    expect(visitorCurrency("en", ["en-IE"], "America/New_York")).toBe("EUR"); // outside the EU: locale decides, as before
    expect(visitorCurrency("en", ["en-GB"], "Europe/London")).toBe("USD");
  });
  it("the Pro page cards use it", () => {
    expect(proPrices("EUR", true, "cs")).toEqual({ monthly: "6,99\u00a0€", annual: "59,99\u00a0€" });
    expect(proPrices("EUR", false, "bg").annual).toBe("39,99\u00a0€");
    expect(foundingPrices("EUR", "cs")).toMatchObject({ annual: "39,99\u00a0€", lifetime: "99\u00a0€" });
  });
});

describe("withdrawal request line (terms PR 258)", () => {
  it("asks to start Pro now; lifetime keeps its own refund rule", () => {
    expect(withdrawalRequestLine("annual")).toMatch(/start Pro right away.*pay only for the days you had it/);
    expect(withdrawalRequestLine("foundingAnnual")).toMatch(/pay only for the days/);
    expect(withdrawalRequestLine("lifetime")).toMatch(/haven’t used the Pro features yet, we refund it in full/);
  });
});
