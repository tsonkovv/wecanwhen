import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheckout, createPortal, isStripeHostedUrl, renewalSentence, type BillingEnv } from "./billing";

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
