/** deps.ts is the only code that talks to the real Stripe and Supabase, and nothing else loads it. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import pg from "pg";
import type { StripeGateway } from "../functions/_shared/billing";

const DB = process.env.WCW_TEST_DATABASE_URL;
const list = vi.fn(async (): Promise<{ data: unknown[] }> => ({ data: [{ invoice: { id: "in_1" } }] }));
const invoices = vi.fn();
const subscriptions = { list: vi.fn(async () => ({ data: [{ id: "sub_1" }] })), search: vi.fn(async () => ({ data: [{ id: "sub_2" }] })) };
const sessions = {
  create: vi.fn(async () => ({ id: "cs_1", url: "https://checkout.stripe.test/c/1" })),
  list: vi.fn(async () => ({ data: [{ id: "cs_1" }] })),
  expire: vi.fn(async () => ({})),
  retrieve: vi.fn(async () => ({ id: "cs_1" })),
};
vi.mock("npm:stripe@23", () => ({ default: class { static createFetchHttpClient() {} static createSubtleCryptoProvider() {} invoicePayments = { list }; invoices = { list: invoices }; subscriptions = subscriptions; checkout = { sessions }; } }));
vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: () => ({}) }));
async function gateway() {
  vi.stubGlobal("Deno", { env: { get: () => "x" } });
  return (await vi.importActual<{ stripe: StripeGateway }>("../functions/_shared/deps")).stripe; // a plain import fails tsc (Deno, npm:)
}

it("a refund asks Stripe for the invoices of exactly this payment", async () => {
  const stripe = await gateway();
  expect(await stripe.invoicesPaidBy("pi_1")).toEqual([{ id: "in_1" }]);
  expect(list).toHaveBeenCalledWith(expect.objectContaining({ payment: { type: "payment_intent", payment_intent: "pi_1" }, expand: ["data.invoice"] }));
});

it("a checkout counts only this customer's plans, and its description goes on the subscription (WCW-272)", async () => {
  const stripe = await gateway();
  expect(await stripe.subscriptionsOf("cus_1")).toEqual([{ id: "sub_1" }]);
  expect(subscriptions.list).toHaveBeenCalledWith({ customer: "cus_1", limit: 100 });
  const p = { mode: "subscription" as const, customer: "cus_1", priceId: "price_1", spaceId: "s1", sponsorId: "u1", successUrl: "https://a.test/ok", cancelUrl: "https://a.test/no", expiresAt: 1 };
  const metadata = { wcw_space_id: "s1", wcw_sponsor_id: "u1" };
  await stripe.createCheckoutSession({ ...p, description: "WeCanWhen Pro, space 2" }, "k1");
  expect(sessions.create).toHaveBeenLastCalledWith(expect.objectContaining({ subscription_data: { metadata, description: "WeCanWhen Pro, space 2" } }), { idempotencyKey: "k1" });
  await stripe.createCheckoutSession(p, "k2");
  expect(sessions.create).toHaveBeenLastCalledWith(expect.objectContaining({ subscription_data: { metadata } }), { idempotencyKey: "k2" });
});

it("one checkout per space: lists this customer's sessions, closes one by its id, and finds a space's plans whoever pays (WCW-272)", async () => {
  const stripe = await gateway();
  expect(await stripe.checkoutSessionsOf("cus_1")).toEqual([{ id: "cs_1" }]);
  expect(sessions.list).toHaveBeenCalledWith({ customer: "cus_1", limit: 100 });
  await stripe.expireCheckoutSession("cs_1");
  expect(sessions.expire).toHaveBeenCalledWith("cs_1");
  expect(await stripe.subscriptionsForSpace("11111111-2222-4333-8444-555555555555")).toEqual([{ id: "sub_2" }]);
  expect(subscriptions.search).toHaveBeenCalledWith({ query: "metadata['wcw_space_id']:'11111111-2222-4333-8444-555555555555'", limit: 100 });
});

it("a purchase is read with its price and with the charge that says whether it was given back (WCW-272)", async () => {
  await (await gateway()).retrieveCheckoutSession("cs_1");
  expect(sessions.retrieve).toHaveBeenCalledWith("cs_1", { expand: ["line_items.data.price", "payment_intent.latest_charge"] });
});

it("other payments are read from this subscription's paid invoices, only the wanted ones, each with its charge (WCW-273)", async () => {
  const stripe = await gateway();
  const invoice = (id: string, amount: number) => ({ id, lines: { data: [{ amount, period: { start: 1, end: 2 } }] } });
  const payment = { amount_paid: 499, payment: { payment_intent: { id: "pi_2", latest_charge: { refunded: false } } } };
  invoices.mockResolvedValueOnce({ data: [invoice("in_2", 499), invoice("in_free", 0)] });
  list.mockClear().mockResolvedValueOnce({ data: [payment] });
  expect(await stripe.paymentsOf("sub_1", (inv) => inv.lines.data[0].amount > 0)).toEqual([payment]);
  expect(invoices.mock.calls).toEqual([[{ subscription: "sub_1", status: "paid", limit: 100 }]]);
  // four levels is the most Stripe expands; its mock server lets more through
  expect(list.mock.calls).toEqual([[{ invoice: "in_2", status: "paid", expand: ["data.payment.payment_intent.latest_charge"], limit: 100 }]]);
});

it.skipIf(!DB)("every database call uses the function's own argument names (Supabase calls by name)", async () => {
  const pool = new pg.Pool({ connectionString: DB });
  const calls = [...readFileSync("supabase/functions/_shared/deps.ts", "utf8").matchAll(/\brpc\("(\w+)", \{([^}]*)\}/g)];
  expect(calls.length).toBeGreaterThan(10);
  for (const [, fn, args] of calls) {
    const { rows } = await pool.query("select coalesce(proargnames, '{}') a from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [fn]);
    expect(rows.map((r) => r.a), fn).toEqual([[...args.matchAll(/(\w+):/g)].map((m) => m[1])]);
  }
  await pool.end();
});
