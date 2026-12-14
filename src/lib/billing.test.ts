import { afterEach, describe, expect, it, vi } from "vitest";
import { billingEnv, createCheckout, createPortal, isStripeHostedUrl, renewalSentence, upgradableSpaces, type BillingEnv, type SpaceBillingStatus } from "./billing";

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

  it("surfaces the server's reason and refuses non-Stripe redirects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "This space already has Pro" }), { status: 409 })));
    await expect(createCheckout(env, "jwt", "s", "monthly", "EUR")).rejects.toThrow("This space already has Pro");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ url: "https://evil.test" }), { status: 200 })));
    await expect(createPortal(env, "jwt")).rejects.toThrow(/could not be opened/);
  });

  it("states renewal terms plainly", () => {
    const base = { interval: "month" as const, currency: "EUR" as const, unit_amount_minor: 499, current_period_end: "2027-01-13T10:00:00Z", past_due_since: null, revoked: false };
    expect(renewalSentence({ ...base, status: "active", cancel_at_period_end: false })).toBe("Renews on 13 January 2027 for €4.99. Cancel any time before then.");
    expect(renewalSentence({ ...base, status: "active", cancel_at_period_end: true })).toBe("Pro ends on 13 January 2027. You will not be charged again.");
    expect(renewalSentence({ ...base, status: "past_due", cancel_at_period_end: false })).toMatch(/payment failed/);
    expect(renewalSentence(null)).toBeNull();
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
});
