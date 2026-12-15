/**
 * Billing lifecycle tests (WCW-010) against a real Postgres with all migrations
 * applied (scripts/pg-local.sh) and the real Stripe SDK for webhook signatures.
 * Only the Stripe HTTP API is faked (in memory). Runs the same request handlers
 * the Edge Functions serve.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import pg from "pg";
import Stripe from "stripe";
import {
  checkoutHandler,
  fromDbError,
  portalHandler,
  webhookHandler,
  BillingError,
  PRO_PRICES,
  type BillingConfig,
  type BillingStore,
  type CheckoutSessionParams,
  type ProLookupKey,
  type StripeEventLike,
  type StripeGateway,
  type StripeSubscriptionLike,
  type SubscriptionSnapshot,
  type UserScope,
} from "../functions/_shared/billing";

const DB = process.env.WCW_TEST_DATABASE_URL;
if (process.env.WCW_REQUIRE_DB_TESTS && !DB) throw new Error("WCW_TEST_DATABASE_URL is required (scripts/pg-local.sh start)");
const WHSEC = "whsec_test_local_only_not_a_real_secret";
const config: BillingConfig = { appOrigin: "https://wecanwhen.test", liveMode: false };
const sdk = new Stripe("sk_test_dummy_for_signature_helpers_only");

describe.skipIf(!DB)("billing (Postgres + Stripe signatures)", () => {
  let pool: pg.Pool;

  /* ---------------------------------------------------------------- db helpers */
  async function as<T>(role: "authenticated" | "anon" | "service_role", uid: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(`set local role ${role}`);
      await c.query("select set_config('request.jwt.claims', $1, true)", [uid ? JSON.stringify({ sub: uid, role }) : ""]);
      const r = await c.query(sql, params);
      await c.query("commit");
      return r.rows as T[];
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  }
  const svc = async <T>(fn: string, args: unknown[]) =>
    (await as<{ r: T }>("service_role", null, `select public.${fn} as r`.replace(fn, `${fn}(${args.map((_, i) => `$${i + 1}`).join(",")})`), args))[0].r;

  async function newUser(name: string): Promise<string> {
    const r = await pool.query("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [
      `${name.toLowerCase()}-${Math.random().toString(36).slice(2)}@example.test`,
      { display_name: name },
    ]);
    return r.rows[0].id;
  }
  async function newSpace(owner: string, people: string[] = []): Promise<string> {
    return (await as<{ id: string }>("authenticated", owner, "select public.create_space('Test home', 'household', $1) as id", [people]))[0].id;
  }
  const addPerson = (admin: string, space: string, name: string) =>
    as("authenticated", admin, "insert into public.space_members (space_id, display_name) values ($1, $2)", [space, name]);
  const status = async (uid: string, space: string) =>
    (await as<{ s: Record<string, unknown> }>("authenticated", uid, "select public.space_billing_status($1) as s", [space]))[0].s;
  const isPro = async (space: string) => (await pool.query("select private.space_is_pro($1) as p", [space])).rows[0].p as boolean;

  const store: BillingStore = {
    beginEvent: (id, type, created) => svc("billing_begin_event", [id, type, created]),
    finishEvent: async (id, outcome, error) => void (await svc("billing_finish_event", [id, outcome, error ?? null])),
    applySubscription: (s) => svc("billing_apply_subscription", [JSON.stringify(s)]),
    revokeForRefund: (c, t, r) => svc("billing_revoke_for_refund", [c, t, r]),
    getCustomer: (u) => svc("billing_get_customer", [u]),
    linkCustomer: (u, c) => svc("billing_link_customer", [u, c]),
  };

  /** Test tokens are user ids; anything else is an invalid token. */
  async function userScope(token: string): Promise<UserScope> {
    const r = await pool.query("select 1 from auth.users where id::text = $1", [token]).catch(() => ({ rowCount: 0 }));
    if (!r.rowCount) throw new BillingError(401, "Sign in first", "unauthenticated");
    return {
      userId: token,
      async checkoutEligibility(spaceId) {
        try {
          return (await as<{ r: { user_id: string; space_id: string; space_name: string } }>(
            "authenticated", token, "select public.billing_checkout_eligibility($1) as r", [spaceId]))[0].r;
        } catch (e) {
          throw fromDbError(e as { code?: string; message?: string });
        }
      },
    };
  }

  /* ---------------------------------------------------------------- fake Stripe API */
  class FakeStripe implements StripeGateway {
    prices = new Map<ProLookupKey, string>(Object.keys(PRO_PRICES).map((k) => [k as ProLookupKey, `price_${k}`]));
    subs = new Map<string, StripeSubscriptionLike>();
    sessions: Array<{ p: CheckoutSessionParams; key: string }> = [];
    customers = 0;
    cancelled: string[] = [];
    failNextRetrieve = false;
    async retrieveSubscription(id: string) {
      if (this.failNextRetrieve) { this.failNextRetrieve = false; throw new Error("stripe unavailable"); }
      const s = this.subs.get(id);
      if (!s) throw new Error(`no such subscription ${id}`);
      return structuredClone(s);
    }
    async cancelSubscriptionNow(id: string) {
      this.cancelled.push(id);
      this.update(id, { status: "canceled", ended_at: nowSec() });
    }
    async priceIdForLookupKey(k: ProLookupKey) { return this.prices.get(k) ?? null; }
    run = Math.random().toString(36).slice(2, 8);
    async createCustomer() { return `cus_${this.run}${++this.customers}`; }
    async createCheckoutSession(p: CheckoutSessionParams, key: string) {
      this.sessions.push({ p, key });
      return { url: `https://checkout.stripe.test/c/${this.sessions.length}` };
    }
    async createPortalSession(c: string, ret: string) { return { url: `https://billing.stripe.test/p/${c}?return=${encodeURIComponent(ret)}` }; }

    /** What Stripe does when the customer pays in hosted Checkout. */
    pay(p: CheckoutSessionParams, status = "active"): StripeSubscriptionLike {
      const key = [...this.prices].find(([, id]) => id === p.priceId)![0];
      const pr = PRO_PRICES[key];
      const id = `sub_${this.run}${this.subs.size + 1}`;
      const sub: StripeSubscriptionLike = {
        id, customer: p.customer, status, cancel_at_period_end: false, ended_at: null, trial_end: null, created: nowSec(),
        metadata: { wcw_space_id: p.spaceId, wcw_sponsor_id: p.sponsorId },
        items: { data: [{ current_period_end: nowSec() + 30 * 86400,
          price: { id: p.priceId, lookup_key: key, currency: pr.currency.toLowerCase(), unit_amount: pr.amountMinor, recurring: { interval: pr.interval } } }] },
      };
      this.subs.set(id, sub);
      return sub;
    }
    update(id: string, patch: Partial<StripeSubscriptionLike>) { this.subs.set(id, { ...this.subs.get(id)!, ...patch }); }
  }

  let fake: FakeStripe;
  let eventSeq = 0;
  const nowSec = () => Math.floor(Date.now() / 1000);
  const webhook = () => webhookHandler({ store, stripe: fake, config, verify: async (raw, sig) => sdk.webhooks.constructEvent(raw, sig, WHSEC) as unknown as StripeEventLike });

  function event(type: string, object: Record<string, unknown>, extra: Partial<StripeEventLike> = {}): StripeEventLike {
    return { id: `evt_test${++eventSeq}_${Math.random().toString(36).slice(2, 8)}`, type, created: nowSec(), livemode: false, data: { object }, ...extra };
  }
  async function deliver(ev: StripeEventLike, secret = WHSEC) {
    const payload = JSON.stringify(ev);
    const sig = sdk.webhooks.generateTestHeaderString({ payload, secret });
    const res = await webhook()(new Request("https://fn.test/stripe-webhook", { method: "POST", headers: { "stripe-signature": sig }, body: payload }));
    return { status: res.status, body: (await res.json()) as { outcome?: string; error?: string } };
  }
  const subEvent = (type: string, subId: string) => event(type, fake.subs.get(subId) as unknown as Record<string, unknown>);

  async function checkout(token: string | null, body: unknown) {
    const res = await checkoutHandler({ store, stripe: fake, config, userScope })(
      new Request("https://fn.test/billing-checkout", {
        method: "POST",
        headers: { "content-type": "application/json", origin: config.appOrigin, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      }));
    return { status: res.status, body: (await res.json()) as { url?: string; error?: string; message?: string }, headers: res.headers };
  }
  /** Owner buys Pro for the space and Stripe confirms it via webhook. */
  async function buyPro(owner: string, space: string, plan = "monthly", currency = "EUR") {
    const r = await checkout(owner, { space_id: space, plan, currency });
    expect(r.status).toBe(200);
    const sub = fake.pay(fake.sessions.at(-1)!.p);
    const d = await deliver(event("checkout.session.completed", { id: "cs_test", mode: "subscription", subscription: sub.id }));
    expect(d.body.outcome).toBe("applied");
    return sub.id;
  }

  beforeAll(() => { pool = new pg.Pool({ connectionString: DB, max: 4 }); });
  afterAll(async () => { await pool?.end(); });
  beforeEach(() => { fake = new FakeStripe(); });

  /* ================================================================ checkout */
  describe("checkout", () => {
    it("refuses unauthenticated callers and bad input", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      expect((await checkout(null, { space_id: space, plan: "monthly", currency: "EUR" })).status).toBe(401);
      expect((await checkout("not-a-user", { space_id: space, plan: "monthly", currency: "EUR" })).status).toBe(401);
      expect((await checkout(owner, { space_id: space, plan: "weekly", currency: "EUR" })).status).toBe(400);
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "USD" })).status).toBe(400);
      expect((await checkout(owner, { space_id: "x; drop table", plan: "monthly", currency: "EUR" })).status).toBe(400);
      expect(fake.sessions).toHaveLength(0);
    });

    it("only an owner or admin of a shared space can start checkout", async () => {
      const owner = await newUser("Ana");
      const stranger = await newUser("Eve");
      const member = await newUser("Ben");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]);

      expect((await checkout(stranger, { space_id: space, plan: "monthly", currency: "EUR" })).status).toBe(403);
      const m = await checkout(member, { space_id: space, plan: "monthly", currency: "EUR" });
      expect(m.status).toBe(403);
      expect(m.body.message).toMatch(/owner or an admin/);
      const personal = (await pool.query("select id from public.spaces where owner_id = $1 and kind = 'personal'", [owner])).rows[0].id;
      expect((await checkout(owner, { space_id: personal, plan: "monthly", currency: "EUR" })).status).toBe(409);
      expect(fake.sessions).toHaveLength(0);
    });

    it("creates a hosted Checkout session with an allowlisted price and server-built URLs", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const r = await checkout(owner, { space_id: space, plan: "annual", currency: "CZK" });
      expect(r.status).toBe(200);
      expect(r.body.url).toMatch(/^https:\/\/checkout\.stripe\.test\//);
      expect(r.headers.get("access-control-allow-origin")).toBe(config.appOrigin);
      const { p, key } = fake.sessions[0];
      expect(p.priceId).toBe("price_wcw_pro_annual_czk");
      expect(p).toMatchObject({ spaceId: space, sponsorId: owner, customer: `cus_${fake.run}1` });
      expect(p.successUrl).toBe(`${config.appOrigin}/app/pro?checkout=success&space=${space}`);
      expect(key).toContain(owner);
      expect(await store.getCustomer(owner)).toBe(`cus_${fake.run}1`);
      // a second attempt reuses the same Stripe customer
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      expect(fake.customers).toBe(1);
      expect(fake.sessions[1].p.customer).toBe(`cus_${fake.run}1`);
    });

    it("the success URL alone grants nothing", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      fake.pay(fake.sessions[0].p); // paid at Stripe, but no webhook yet
      expect(await isPro(space)).toBe(false);
      expect((await status(owner, space)).member_cap).toBe(4);
    });

    it("refuses when prices are not configured in Stripe", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      fake.prices.clear();
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" })).status).toBe(503);
    });

    it("one sponsored space per person, and a Pro space cannot be bought twice", async () => {
      const owner = await newUser("Ana");
      const a = await newSpace(owner);
      const b = await newSpace(owner);
      await buyPro(owner, a);
      const again = await checkout(owner, { space_id: a, plan: "annual", currency: "EUR" });
      expect(again.status).toBe(409);
      expect(again.body.message).toMatch(/already has Pro/);
      const other = await checkout(owner, { space_id: b, plan: "monthly", currency: "EUR" });
      expect(other.status).toBe(409);
      expect(other.body.message).toMatch(/another space/);
    });
  });

  /* ================================================================ webhooks */
  describe("webhooks", () => {
    it("successful payment turns Pro on for everyone in that space only", async () => {
      const owner = await newUser("Ana");
      const member = await newUser("Ben");
      const space = await newSpace(owner, ["P1", "P2"]); // 3 people
      const other = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]); // 4 people: full on Free (WCW-D71)
      await expect(addPerson(owner, space, "P3")).rejects.toThrow(/space is full: it holds up to 4 people on Free\. Pro makes room for 8/);

      await buyPro(owner, space);
      expect(await isPro(space)).toBe(true);
      expect(await isPro(other)).toBe(false);

      const forMember = await status(member, space);
      expect(forMember).toMatchObject({ pro: true, member_cap: 8, is_sponsor: false, subscription: null });
      const forOwner = await status(owner, space);
      expect(forOwner).toMatchObject({ pro: true, is_sponsor: true });
      expect(forOwner.subscription).toMatchObject({ status: "active", interval: "month", currency: "EUR", unit_amount_minor: 499 });

      for (let i = 5; i <= 8; i++) await addPerson(owner, space, `P${i}`);
      await expect(addPerson(owner, space, "P9")).rejects.toThrow(/Pro spaces hold up to 8 people/);
    });

    it("rejects bad signatures and records nothing", async () => {
      const ev = event("customer.subscription.updated", { id: "sub_nope" });
      expect((await deliver(ev, "whsec_wrong_secret_wrong_secret")).status).toBe(400);
      const payload = JSON.stringify(ev);
      const sig = sdk.webhooks.generateTestHeaderString({ payload, secret: WHSEC });
      const tampered = payload.replace("sub_nope", "sub_evil");
      const res = await webhook()(new Request("https://fn.test", { method: "POST", headers: { "stripe-signature": sig }, body: tampered }));
      expect(res.status).toBe(400);
      const res2 = await webhook()(new Request("https://fn.test", { method: "POST", body: payload }));
      expect(res2.status).toBe(400);
      expect((await pool.query("select count(*)::int n from private.stripe_events where id = $1", [ev.id])).rows[0].n).toBe(0);
    });

    it("duplicate deliveries are processed once", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions[0].p);
      const ev = event("customer.subscription.created", sub as unknown as Record<string, unknown>);
      expect((await deliver(ev)).body.outcome).toBe("applied");
      expect((await deliver(ev)).body.outcome).toBe("duplicate");
      expect((await deliver(ev)).body.outcome).toBe("duplicate");
      const row = (await pool.query("select attempts, outcome from private.stripe_events where id = $1", [ev.id])).rows[0];
      expect(row).toEqual({ attempts: 3, outcome: "applied" });
      expect((await pool.query("select count(*)::int n from private.space_subscriptions where space_id = $1", [space])).rows[0].n).toBe(1);
    });

    it("delayed and out-of-order events converge on Stripe's current state", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions[0].p);
      const created = subEvent("customer.subscription.created", sub.id); // captured while active
      fake.update(sub.id, { status: "canceled", ended_at: nowSec() });
      // "deleted" arrives first, the older "created" arrives late
      expect((await deliver(subEvent("customer.subscription.deleted", sub.id))).body.outcome).toBe("applied");
      expect((await deliver(created)).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(false); // the late event did not resurrect Pro

      // a snapshot read earlier than the stored one is ignored
      const old: SubscriptionSnapshot = {
        id: sub.id, customer_id: `cus_${fake.run}1`, space_id: space, sponsor_id: owner, price_lookup_key: "wcw_pro_monthly_eur",
        interval: "month", currency: "EUR", unit_amount_minor: 499, status: "active", cancel_at_period_end: false,
        current_period_end: null, trial_end: null, ended_at: null, created_at: new Date().toISOString(),
        synced_at: new Date(Date.now() - 60_000).toISOString(),
      };
      expect(await store.applySubscription(old)).toBe("stale");
      expect(await isPro(space)).toBe(false);
    });

    it("failed processing answers 500 so Stripe retries, then succeeds", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions[0].p);
      const ev = subEvent("customer.subscription.created", sub.id);
      fake.failNextRetrieve = true;
      expect((await deliver(ev)).status).toBe(500);
      expect(await isPro(space)).toBe(false);
      const r = await deliver(ev);
      expect(r).toMatchObject({ status: 200, body: { outcome: "applied" } });
      expect(await isPro(space)).toBe(true);
    });

    it("failed renewal: Pro stays during the 7-day grace, then stops; paying restores it", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      fake.update(subId, { status: "past_due" });
      await deliver(event("invoice.payment_failed", { id: "in_1", parent: { subscription_details: { subscription: subId } } }));
      expect(await isPro(space)).toBe(true);
      expect(((await status(owner, space)).subscription as Record<string, unknown>).status).toBe("past_due");

      await pool.query("update private.space_subscriptions set past_due_since = now() - interval '8 days' where stripe_subscription_id = $1", [subId]);
      expect(await isPro(space)).toBe(false);
      // a further past_due update keeps the original grace start
      await deliver(subEvent("customer.subscription.updated", subId));
      expect(await isPro(space)).toBe(false);

      fake.update(subId, { status: "active" });
      await deliver(event("invoice.paid", { id: "in_2", subscription: subId })); // older invoice shape also handled
      expect(await isPro(space)).toBe(true);
      expect((await pool.query("select past_due_since from private.space_subscriptions where stripe_subscription_id = $1", [subId])).rows[0].past_due_since).toBeNull();
    });

    it("unpaid and incomplete_expired subscriptions give no Pro", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      fake.update(subId, { status: "unpaid" });
      await deliver(subEvent("customer.subscription.updated", subId));
      expect(await isPro(space)).toBe(false);

      const owner2 = await newUser("Cy");
      const space2 = await newSpace(owner2);
      await checkout(owner2, { space_id: space2, plan: "monthly", currency: "EUR" });
      const s2 = fake.pay(fake.sessions.at(-1)!.p, "incomplete");
      await deliver(subEvent("customer.subscription.created", s2.id));
      expect(await isPro(space2)).toBe(false);
      fake.update(s2.id, { status: "incomplete_expired" });
      await deliver(subEvent("customer.subscription.updated", s2.id));
      expect(await isPro(space2)).toBe(false);
      // an abandoned first attempt does not block buying again
      expect((await checkout(owner2, { space_id: space2, plan: "monthly", currency: "EUR" })).status).toBe(200);
    });

    it("cancellation keeps Pro to the period end; expiry keeps every person and all data", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space, "annual", "EUR");
      for (let i = 2; i <= 8; i++) await addPerson(owner, space, `P${i}`); // 8 people, over the Free cap
      await as("authenticated", owner, "insert into public.notes (space_id, body) values ($1, 'Pro-era note')", [space]);

      await expect(as("authenticated", owner, "delete from public.spaces where id = $1", [space])).rejects.toThrow(/Cancel Pro/);

      fake.update(subId, { cancel_at_period_end: true });
      await deliver(subEvent("customer.subscription.updated", subId));
      expect(await isPro(space)).toBe(true);
      expect(((await status(owner, space)).subscription as Record<string, unknown>).cancel_at_period_end).toBe(true);

      fake.update(subId, { status: "canceled", ended_at: nowSec() });
      await deliver(subEvent("customer.subscription.deleted", subId));
      expect(await isPro(space)).toBe(false);
      const s = await status(owner, space);
      expect(s).toMatchObject({ pro: false, member_cap: 4, seats_used: 8 });
      expect((await pool.query("select count(*)::int n from public.space_members where space_id = $1", [space])).rows[0].n).toBe(8);
      const notes = await as<{ body: string }>("authenticated", owner, "select body from public.notes where space_id = $1", [space]);
      expect(notes.map((n) => n.body)).toEqual(["Pro-era note"]);
      // core collaboration continues; only growth beyond the Free cap stops
      await as("authenticated", owner, "insert into public.notes (space_id, body) values ($1, 'after expiry')", [space]);
      await expect(addPerson(owner, space, "P9")).rejects.toThrow(/holds up to 4 people on Free/);
      await expect(as("authenticated", owner, "select public.create_invitation($1)", [space])).rejects.toThrow(/space is full/);
      // they can subscribe again
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" })).status).toBe(200);
    });

    it("a full refund ends Pro now and stops renewals; a partial refund changes nothing", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const customer = (await store.getCustomer(owner))!;
      const charge = (refunded: boolean) => event("charge.refunded", { id: "ch_1", customer, refunded, amount: 499, amount_refunded: refunded ? 499 : 100, created: nowSec() + 1 });

      expect((await deliver(charge(false))).body.outcome).toBe("ignored:partial_refund");
      expect(await isPro(space)).toBe(true);
      expect(fake.cancelled).toEqual([]);

      expect((await deliver(charge(true))).body.outcome).toBe("revoked");
      expect(fake.cancelled).toEqual([subId]);
      expect(await isPro(space)).toBe(false);
      expect(((await status(owner, space)).subscription)).toBeNull(); // canceled subscriptions are not shown as current
      const row = (await pool.query("select status, revoked_at is not null r from private.space_subscriptions where stripe_subscription_id = $1", [subId])).rows[0];
      expect(row).toEqual({ status: "canceled", r: true });
    });

    it("subscriptions cannot be pointed at a space the sponsor does not run", async () => {
      const owner = await newUser("Ana");
      const victimOwner = await newUser("Vic");
      const space = await newSpace(owner);
      const victim = await newSpace(victimOwner);
      const subId = await buyPro(owner, space);

      // metadata edited later (e.g. in the dashboard) cannot move Pro to another space
      fake.update(subId, { metadata: { wcw_space_id: victim, wcw_sponsor_id: owner } });
      await deliver(subEvent("customer.subscription.updated", subId));
      expect(await isPro(space)).toBe(true);
      expect(await isPro(victim)).toBe(false);

      // a new subscription whose metadata names someone else's space is rejected
      const p = { ...fake.sessions[0].p, spaceId: victim };
      const forged = fake.pay(p);
      expect((await deliver(subEvent("customer.subscription.created", forged.id))).body.outcome).toBe("rejected:sponsor_not_admin");
      // ...and one whose customer does not belong to the named sponsor
      const forged2 = fake.pay({ ...p, sponsorId: victimOwner });
      expect((await deliver(subEvent("customer.subscription.created", forged2.id))).body.outcome).toBe("rejected:customer_mismatch");
      expect(await isPro(victim)).toBe(false);
    });

    it("ignores non-Pro prices and live-mode events while billing is in test mode", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions[0].p);
      fake.update(sub.id, { items: { data: [{ ...sub.items.data[0], price: { ...sub.items.data[0].price, lookup_key: "something_else" } }] } });
      expect((await deliver(subEvent("customer.subscription.created", sub.id))).body.outcome).toBe("ignored:not_pro_price");
      expect((await deliver(event("customer.subscription.created", { id: sub.id }, { livemode: true }))).body.outcome).toBe("ignored:livemode_disabled");
      expect(await isPro(space)).toBe(false);
    });
  });

  /* ================================================================ access control */
  describe("access control", () => {
    it("clients cannot read billing tables or call webhook functions", async () => {
      const owner = await newUser("Ana");
      for (const role of ["authenticated", "anon"] as const) {
        const uid = role === "anon" ? null : owner;
        await expect(as(role, uid, "select * from private.space_subscriptions")).rejects.toThrow(/permission denied/);
        await expect(as(role, uid, "select * from private.billing_customers")).rejects.toThrow(/permission denied/);
        await expect(as(role, uid, "select * from private.stripe_events")).rejects.toThrow(/permission denied/);
        await expect(as(role, uid, "select public.billing_apply_subscription('{}'::jsonb)")).rejects.toThrow(/permission denied/);
        await expect(as(role, uid, "select public.billing_link_customer($1, 'cus_x')", [owner])).rejects.toThrow(/permission denied/);
        await expect(as(role, uid, "select public.billing_revoke_for_refund('cus_x', now(), 'x')")).rejects.toThrow(/permission denied/);
      }
      await expect(as("anon", null, "select public.space_billing_status(gen_random_uuid())")).rejects.toThrow(/permission denied/);
    });

    it("non-members cannot see a space's billing status", async () => {
      const owner = await newUser("Ana");
      const eve = await newUser("Eve");
      const space = await newSpace(owner);
      await expect(status(eve, space)).rejects.toThrow(/Not allowed/);
    });

    it("the portal opens only the caller's own billing account", async () => {
      const owner = await newUser("Ana");
      const other = await newUser("Ben");
      const space = await newSpace(owner);
      const portal = (tok: string | null) => portalHandler({ store, stripe: fake, config, userScope })(
        new Request("https://fn.test/billing-portal", { method: "POST", headers: tok ? { authorization: `Bearer ${tok}` } : {} }));
      expect((await portal(null)).status).toBe(401);
      expect((await portal(other)).status).toBe(404);
      await buyPro(owner, space);
      const r = await portal(owner);
      expect(r.status).toBe(200);
      const { url } = (await r.json()) as { url: string };
      expect(url).toContain((await store.getCustomer(owner))!);
      expect(url).toContain(encodeURIComponent(`${config.appOrigin}/app/pro`));
    });

    it("CORS only for the app origin", async () => {
      const res = await checkoutHandler({ store, stripe: fake, config, userScope })(
        new Request("https://fn.test", { method: "OPTIONS", headers: { origin: "https://evil.test" } }));
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    });
  });
});
