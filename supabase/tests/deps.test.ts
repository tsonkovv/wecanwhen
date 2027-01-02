/** deps.ts is the only code that talks to the real Stripe and Supabase, and nothing else loads it. */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import pg from "pg";
import type { StripeGateway } from "../functions/_shared/billing";

const DB = process.env.WCW_TEST_DATABASE_URL;
const list = vi.fn(async () => ({ data: [{ invoice: { id: "in_1" } }] }));
vi.mock("npm:stripe@23", () => ({ default: class { static createFetchHttpClient() {} static createSubtleCryptoProvider() {} invoicePayments = { list }; } }));
vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: () => ({}) }));

it("a refund asks Stripe for the invoices of exactly this payment", async () => {
  vi.stubGlobal("Deno", { env: { get: () => "x" } });
  const { stripe } = await vi.importActual<{ stripe: StripeGateway }>("../functions/_shared/deps"); // a plain import fails tsc (Deno, npm:)
  expect(await stripe.invoicesPaidBy("pi_1")).toEqual([{ id: "in_1" }]);
  expect(list).toHaveBeenCalledWith(expect.objectContaining({ payment: { type: "payment_intent", payment_intent: "pi_1" }, expand: ["data.invoice"] }));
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
