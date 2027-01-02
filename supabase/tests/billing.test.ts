/**
 * Billing lifecycle tests (WCW-010) against a real Postgres with all migrations
 * applied (scripts/pg-local.sh) and the real Stripe SDK for webhook signatures.
 * Only the Stripe HTTP API is faked (in memory). Runs the same request handlers
 * the Edge Functions serve.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pg from "pg";
import Stripe from "stripe";
import {
  checkoutHandler,
  giftCheckoutHandler,
  fromDbError,
  portalHandler,
  webhookHandler,
  BillingError,
  PRO_PRICES,
  LIFETIME_PRICES,
  GIFT_PRICES,
  type BillingConfig,
  type GiftCheckoutParams,
  type GiftLookupKey,
  type BillingStore,
  type CheckoutSessionParams,
  type LifetimeLookupKey,
  type ProLookupKey,
  type StripeCheckoutSessionLike,
  type StripeEventLike,
  type StripeGateway,
  type StripeInvoiceLike,
  type StripeInvoicePaymentLike,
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
    revokeSubscriptionForRefund: (id, r) => svc("billing_revoke_subscription_for_refund", [id, r]),
    applyLifetime: (l) => svc("billing_apply_lifetime", [JSON.stringify(l)]),
    revokeLifetimeForRefund: (pi, r) => svc("billing_revoke_lifetime_for_refund", [pi, r]),
    applyGift: (g) => svc("billing_apply_gift", [JSON.stringify(g)]),
    revokeGiftForRefund: (pi, r) => svc("billing_revoke_gift_for_refund", [pi, r]),
    foundingStatus: () => svc("billing_founding_status", []),
    getCustomer: (u) => svc("billing_get_customer", [u]),
    linkCustomer: (u, c) => svc("billing_link_customer", [u, c]),
  };

  /** Test tokens are user ids; anything else is an invalid token. */
  async function userScope(token: string): Promise<UserScope> {
    const r = await pool.query("select 1 from auth.users where id::text = $1", [token]).catch(() => ({ rowCount: 0 }));
    if (!r.rowCount) throw new BillingError(401, "Sign in first", "unauthenticated");
    return {
      userId: token,
      async giftEligibility() {
        return (await as<{ r: { user_id: string } }>("authenticated", token, "select public.gift_checkout_eligibility() as r"))[0].r;
      },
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
    prices = new Map<ProLookupKey | LifetimeLookupKey, string>(
      [...Object.keys(PRO_PRICES), ...Object.keys(LIFETIME_PRICES), ...Object.keys(GIFT_PRICES)].map((k) => [k as ProLookupKey, `price_${k}`]));
    giftSessions: Array<{ p: GiftCheckoutParams; key: string }> = [];
    checkoutSessions = new Map<string, StripeCheckoutSessionLike>();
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
    failNextCancel = false;
    async cancelSubscriptionNow(id: string) {
      if (this.failNextCancel) { this.failNextCancel = false; throw new Error("stripe unavailable"); }
      this.cancelled.push(id);
      this.update(id, { status: "canceled", ended_at: nowSec() });
    }
    async priceIdForLookupKey(k: ProLookupKey | LifetimeLookupKey | GiftLookupKey) { return this.prices.get(k as ProLookupKey) ?? null; }
    async createGiftCheckoutSession(p: GiftCheckoutParams, key: string) {
      this.giftSessions.push({ p, key });
      this.openSession("payment", p.customer, p.buyerId);
      return { url: `https://checkout.stripe.test/g/${this.giftSessions.length}` };
    }
    /** What Stripe does when the buyer pays a gift Checkout. */
    payGift(p: GiftCheckoutParams, paymentStatus = "paid"): StripeCheckoutSessionLike {
      const key = [...this.prices].find(([, id]) => id === p.priceId)![0] as string;
      const pr = (GIFT_PRICES as Record<string, { currency: string; amountMinor: number }>)[key] ?? LIFETIME_PRICES[key as LifetimeLookupKey];
      const n = this.checkoutSessions.size + 1;
      const cs: StripeCheckoutSessionLike = {
        id: `cs_${this.run}g${n}`, mode: "payment", status: "complete", client_reference_id: p.buyerId, payment_status: paymentStatus, customer: p.customer,
        payment_intent: `pi_${this.run}g${n}`, created: nowSec(), metadata: { wcw_gift: p.kind, wcw_buyer_id: p.buyerId },
        line_items: { data: [{ price: { id: p.priceId, lookup_key: key, currency: pr.currency.toLowerCase(), unit_amount: pr.amountMinor, recurring: null } }] },
      };
      this.checkoutSessions.set(cs.id, cs);
      return cs;
    }
    /** Payments given back in full. */
    refunded = new Set<string>();
    async retrieveCheckoutSession(id: string): Promise<StripeCheckoutSessionLike> {
      const s = this.checkoutSessions.get(id);
      if (!s) throw new Error(`no such checkout session ${id}`);
      const pi = s.payment_intent as string | null; // read by its id, a session comes with its payment and that one's latest charge
      return structuredClone({ ...s, payment_intent: pi && { id: pi, latest_charge: { refunded: this.refunded.has(pi) } } });
    }
    /** What Stripe does when the customer pays a one-time (lifetime) Checkout. */
    payOnce(p: CheckoutSessionParams, paymentStatus = "paid"): StripeCheckoutSessionLike {
      const key = [...this.prices].find(([, id]) => id === p.priceId)![0] as LifetimeLookupKey;
      const pr = LIFETIME_PRICES[key];
      const n = this.checkoutSessions.size + 1;
      const cs: StripeCheckoutSessionLike = {
        id: `cs_${this.run}${n}`, mode: "payment", status: "complete", client_reference_id: p.spaceId, payment_status: paymentStatus, customer: p.customer,
        payment_intent: `pi_${this.run}${n}`, created: nowSec(), metadata: { wcw_space_id: p.spaceId, wcw_sponsor_id: p.sponsorId },
        line_items: { data: [{ price: { id: p.priceId, lookup_key: key, currency: pr.currency.toLowerCase(), unit_amount: pr.amountMinor, recurring: null } }] },
      };
      this.checkoutSessions.set(cs.id, cs);
      return cs;
    }
    run = Math.random().toString(36).slice(2, 8);
    async createCustomer() { return `cus_${this.run}${++this.customers}`; }
    private openSession(mode: string, customer: string, reference: string): string {
      const id = `cs_${this.run}${this.checkoutSessions.size + 1}`;
      this.checkoutSessions.set(id, { id, mode, status: "open", client_reference_id: reference, payment_status: "unpaid", customer, payment_intent: null, created: nowSec(), metadata: {} });
      return id;
    }
    /** Like Stripe: a key seen before gets its first answer again, whatever became of that session, and is refused with other parameters. */
    private answers = new Map<string, { asked: string; id: string }>();
    async createCheckoutSession(p: CheckoutSessionParams, key: string) {
      const asked = JSON.stringify(p);
      const seen = this.answers.get(key);
      if (seen && seen.asked !== asked) throw new Error("Keys for idempotent requests can only be used with the same parameters they were first used with.");
      this.sessions.push({ p, key });
      const id = seen?.id ?? this.openSession(p.mode, p.customer, p.spaceId);
      this.answers.set(key, { asked, id });
      return { id, url: `https://checkout.stripe.test/c/${id}` };
    }
    failNextSessionList = false;
    async checkoutSessionsOf(customer: string) {
      if (this.failNextSessionList) { this.failNextSessionList = false; throw new Error("stripe unavailable"); }
      return structuredClone([...this.checkoutSessions.values()].filter((c) => c.customer === customer).reverse());
    }
    failNextExpire = false;
    async expireCheckoutSession(id: string) {
      if (this.failNextExpire) { this.failNextExpire = false; throw new Error("stripe unavailable"); }
      const c = this.checkoutSessions.get(id)!;
      if (c.status !== "open") throw new Error(`Only Checkout Sessions with a status in ["open"] can be expired. This Checkout Session has a status of \`${c.status}\`.`);
      this.checkoutSessions.set(id, { ...c, status: "expired" });
    }
    failNextSearch = false;
    async subscriptionsForSpace(space: string) {
      if (this.failNextSearch) { this.failNextSearch = false; throw new Error("stripe unavailable"); }
      return structuredClone([...this.subs.values()].filter((x) => x.metadata.wcw_space_id === space));
    }
    failNextSubscriptionList = false;
    /** Stripe's default list: everything that hasn't ended. */
    async subscriptionsOf(customer: string) {
      if (this.failNextSubscriptionList) { this.failNextSubscriptionList = false; throw new Error("stripe unavailable"); }
      return structuredClone([...this.subs.values()].filter((s) => s.customer === customer && !["canceled", "incomplete_expired"].includes(s.status)));
    }
    /** Payment → the invoices it paid (Stripe's invoice payments, with the invoice expanded). */
    invoices = new Map<string, Record<string, unknown>[]>();
    failNextInvoiceLookup = false;
    async invoicesPaidBy(pi: string) {
      if (this.failNextInvoiceLookup) { this.failNextInvoiceLookup = false; throw new Error("stripe unavailable"); }
      return structuredClone(this.invoices.get(pi) ?? []);
    }
    /** Payment → its invoice as Stripe keeps it: the days it pays for, and its payments with their charges. */
    bills = new Map<string, StripeInvoiceLike & { sub: string; status: string; period_start: number; period_end: number; payments: StripeInvoicePaymentLike[] }>();
    failNextPaymentLookup = false;
    async paymentsOf(subId: string, wanted: (invoice: StripeInvoiceLike) => boolean) {
      if (this.failNextPaymentLookup) { this.failNextPaymentLookup = false; throw new Error("stripe unavailable"); }
      const paid = [...new Set(this.bills.values())].filter((b) => b.sub === subId && b.status === "paid");
      return structuredClone(paid.filter(wanted).flatMap((b) => b.payments));
    }
    /**
     * What Stripe does when a subscription's invoice is paid, the first one or a renewal: the charge. It names no invoice (gone from the API since 2025-03-31).
     * It pays for the days `from` to `to`, counted from now. `on`: a charge whose invoice takes this payment too.
     */
    payInvoice(subId: string, { from = -1, to = 29, on }: { from?: number; to?: number; on?: Record<string, unknown> } = {}): Record<string, unknown> {
      const sub = this.subs.get(subId)!;
      const n = this.invoices.size + 1;
      const pi = `pi_${this.run}i${n}`;
      const charge = { id: `ch_${this.run}${n}`, customer: sub.customer, payment_intent: pi, amount: 499, amount_refunded: 0, refunded: false, created: nowSec() };
      const day = (d: number) => nowSec() + d * 86400;
      const bill = on ? this.bills.get(on.payment_intent as string)! : {
        sub: subId, status: "paid", payments: [],
        lines: { data: [{ amount: 499, period: { start: day(from), end: day(to) } }] },
        period_start: day(from - 30), period_end: day(from), // like Stripe's: the month before, not the one it pays for
      };
      bill.payments.push({ amount_paid: 499, status_transitions: { paid_at: nowSec() }, payment: { payment_intent: { id: pi, latest_charge: charge } } });
      this.bills.set(pi, bill);
      this.invoices.set(pi, [{ id: `in_${this.run}${n}`, parent: { type: "subscription_details", subscription_details: { subscription: subId } } }]);
      return charge;
    }
    portalFlows: Array<string | undefined> = [];
    async createPortalSession(c: string, ret: string, flow?: string) {
      this.portalFlows.push(flow);
      return { url: `https://billing.stripe.test/p/${c}?return=${encodeURIComponent(ret)}` };
    }

    /** What Stripe does when the customer pays in hosted Checkout. */
    pay(p: CheckoutSessionParams, status = "active", created = nowSec()): StripeSubscriptionLike {
      const key = [...this.prices].find(([, id]) => id === p.priceId)![0] as ProLookupKey;
      const pr = PRO_PRICES[key];
      const id = `sub_${this.run}${this.subs.size + 1}`;
      const sub: StripeSubscriptionLike = {
        id, customer: p.customer, status, cancel_at_period_end: false, cancel_at: null, ended_at: null, trial_end: null, created,
        metadata: { wcw_space_id: p.spaceId, wcw_sponsor_id: p.sponsorId }, description: p.description ?? null,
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
  /** The whole charge is given back: Stripe marks it and sends the event. */
  const refundOf = (charge: Record<string, unknown>) => event("charge.refunded", Object.assign(charge, { refunded: true, amount_refunded: charge.amount }));
  const subEvent = (type: string, subId: string) => event(type, fake.subs.get(subId) as unknown as Record<string, unknown>);

  async function checkout(token: string | null, body: unknown, cfg: BillingConfig = config, now?: () => Date) {
    const res = await checkoutHandler({ store, stripe: fake, config: cfg, userScope, now })(
      new Request("https://fn.test/billing-checkout", {
        method: "POST",
        headers: { "content-type": "application/json", origin: config.appOrigin, ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body),
      }));
    return { status: res.status, body: (await res.json()) as { url?: string; error?: string; message?: string }, headers: res.headers };
  }
  /** Owner buys Pro for the space and Stripe confirms it via webhook. */
  async function buyPro(owner: string, space: string, plan = "monthly", currency = "EUR", daysAgo = 0) {
    const r = await checkout(owner, { space_id: space, plan, currency });
    expect(r.status).toBe(200);
    const sub = fake.pay(fake.sessions.at(-1)!.p, "active", nowSec() - daysAgo * 86400);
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

    it("Pro for each space a person runs (WCW-D120 M2 b), but a Pro space cannot be bought twice", async () => {
      const owner = await newUser("Ana");
      const a = await newSpace(owner);
      const b = await newSpace(owner);
      await buyPro(owner, a);
      const again = await checkout(owner, { space_id: a, plan: "annual", currency: "EUR" });
      expect(again.status).toBe(409);
      expect(again.body.message).toMatch(/already has Pro/);
      // a second space gets its own Pro at the same price, on its own subscription
      await buyPro(owner, b);
      expect(await isPro(a)).toBe(true);
      expect(await isPro(b)).toBe(true);
      expect(await status(owner, a)).toMatchObject({ pro: true, is_sponsor: true });
      expect(await status(owner, b)).toMatchObject({ pro: true, is_sponsor: true });
      const subs = (await pool.query("select space_id, unit_amount_minor from private.space_subscriptions where sponsor_id = $1 order by created_at", [owner])).rows;
      expect(subs).toHaveLength(2);
      expect(new Set(subs.map((r) => r.space_id))).toEqual(new Set([a, b]));
      expect(subs[0].unit_amount_minor).toBe(subs[1].unit_amount_minor);
      expect((await checkout(owner, { space_id: b, plan: "monthly", currency: "EUR" })).status).toBe(409);
    });

    it("each Pro plan of one payer gets its own neutral description for Stripe's portal, never the space's name or kind (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const described = () => fake.sessions.at(-1)!.p.description;
      const first = await buyPro(owner, await newSpace(owner));
      expect(described()).toBe("WeCanWhen Pro, space 1");
      await buyPro(owner, await newSpace(owner), "annual", "CZK");
      expect(described()).toBe("WeCanWhen Pro, space 2");
      // the first one ends, which leaves one plan: the next must not read like it
      fake.update(first, { status: "canceled", ended_at: nowSec() });
      await buyPro(owner, await newSpace(owner));
      expect(described()).toBe("WeCanWhen Pro, space 3");
      // plans from before this have no description and still count; a first payment that never went through doesn't
      for (const id of [...fake.subs.keys()]) fake.update(id, { description: null });
      fake.pay(fake.sessions[0].p, "incomplete");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      expect(described()).toBe("WeCanWhen Pro, space 3");
      // newSpace calls every space "Test home", a household
      expect(JSON.stringify(fake.sessions)).not.toMatch(/test home|household/i);

      // bought once, so not in the portal's list of subscriptions: nothing to count
      fake.failNextSubscriptionList = true;
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, { ...config, ladder: true });
      expect(described()).toBeUndefined();
      expect(fake.failNextSubscriptionList).toBe(true);
    });

    it("the plans can't be counted: the checkout opens without a description, and a second tap within the minute works too (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const at = new Date();
      const tap = () => checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }, config, () => at);
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      fake.failNextSubscriptionList = true;
      expect((await tap()).status).toBe(200);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining("stripe unavailable"));
      logged.mockRestore();
      expect(fake.sessions.at(-1)!.p.description).toBeUndefined();
      // counted this time, so the parameters differ: Stripe would refuse the same idempotency key
      expect((await tap()).status).toBe(200);
      expect(fake.sessions.at(-1)!.p.description).toBe("WeCanWhen Pro, space 1");
    });

    /** The session the buyer is sent to, by the address the checkout answered with. */
    const sentTo = (r: { status: number; body: { url?: string } }) => {
      expect(r.status).toBe(200);
      return fake.checkoutSessions.get(r.body.url!.split("/").at(-1)!)!;
    };
    const stateOf = (id: string) => fake.checkoutSessions.get(id)!.status;

    it("opening another plan closes the space's earlier checkout; another space's checkout and a gift stay open (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const other = sentTo(await checkout(owner, { space_id: await newSpace(owner), plan: "monthly", currency: "EUR" }));
      await fake.createGiftCheckoutSession({ customer: other.customer as string, priceId: "price_wcw_gift_year_eur", buyerId: owner, kind: "year", successUrl: "", cancelUrl: "", expiresAt: 0 }, "gift");
      const gift = [...fake.checkoutSessions.keys()].at(-1)!;

      const monthly = sentTo(await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }));
      const yearly = sentTo(await checkout(owner, { space_id: space, plan: "annual", currency: "EUR" }));
      expect(stateOf(monthly.id)).toBe("expired");
      const pass = sentTo(await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, { ...config, ladder: true }));
      expect(stateOf(yearly.id)).toBe("expired");
      expect([pass.id, other.id, gift].map(stateOf)).toEqual(["open", "open", "open"]);
    });

    it("back to an earlier plan within the minute opens a fresh checkout, not the closed one (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const at = new Date();
      const tap = async (plan: string) => sentTo(await checkout(owner, { space_id: space, plan, currency: "EUR" }, config, () => at));
      const first = await tap("monthly");
      expect((await tap("monthly")).id).toBe(first.id); // a double tap is still one checkout
      expect(stateOf(first.id)).toBe("open");
      for (const plan of ["annual", "monthly", "annual", "monthly"]) {
        const now = await tap(plan);
        expect(now.status, plan).toBe("open");
        expect([...fake.checkoutSessions.values()].filter((c) => c.status === "open").map((c) => c.id), plan).toEqual([now.id]);
      }
    });

    it("paid a moment ago, and Stripe's event hasn't reached us yet: no second checkout to pay (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const other = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      fake.pay(fake.sessions[0].p); // the database still says that Pro can be bought
      for (const plan of ["monthly", "annual"]) {
        expect(await checkout(owner, { space_id: space, plan, currency: "EUR" }), plan).toMatchObject({ status: 409, body: { error: "not_eligible", message: "This space already has Pro" } });
      }
      expect(fake.sessions).toHaveLength(1);

      // a lifetime pass isn't a subscription: within its minute the paid checkout comes back
      const at = new Date();
      const buyPass = async () => sentTo(await checkout(owner, { space_id: other, plan: "lifetime", currency: "EUR" }, { ...config, ladder: true }, () => at));
      const paid = await buyPass();
      fake.checkoutSessions.set(paid.id, { ...paid, status: "complete" });
      expect((await buyPass()).id).toBe(paid.id);
    });

    it("the earlier checkout can't be found or closed: logged, and the new one opens all the same (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const monthly = sentTo(await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }));
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        fake.failNextSessionList = true;
        expect(sentTo(await checkout(owner, { space_id: space, plan: "annual", currency: "EUR" })).status).toBe("open");
        expect(logged).toHaveBeenLastCalledWith(expect.stringContaining(space));
        // found this time, and Stripe refuses to close the first of the two: the other one is closed all the same
        fake.failNextExpire = true;
        expect(sentTo(await checkout(owner, { space_id: space, plan: "monthly", currency: "CZK" })).status).toBe("open");
        expect(logged).toHaveBeenLastCalledWith(expect.stringMatching(/cs_\w+.*stripe unavailable/));
        expect(stateOf(monthly.id)).toBe("expired");
      } finally {
        logged.mockRestore();
      }
    });

    it("two payers, one space: the second payment is logged for a person to refund, and nothing is cancelled (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const admin = await newUser("Ben");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", admin, "select public.claim_invitation($1)", [tok]);
      await as("authenticated", owner, "update public.space_members set role = 'admin' where space_id = $1 and user_id = $2", [space, admin]);
      // each has their own Stripe customer, so neither checkout can close the other
      const [a, b] = [sentTo(await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" })), sentTo(await checkout(admin, { space_id: space, plan: "annual", currency: "EUR" }))];
      expect([a, b].map((c) => stateOf(c.id))).toEqual(["open", "open"]);

      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const [first, second] = fake.sessions.map(({ p }) => p);
        const pay = async (p: CheckoutSessionParams) => {
          const sub = fake.pay(p);
          expect((await deliver(event("checkout.session.completed", { id: "cs_test", mode: "subscription", subscription: sub.id }))).body.outcome).toBe("applied");
          return sub.id;
        };
        const ours = await pay(first);
        expect(logged).not.toHaveBeenCalled();
        const theirs = await pay(second);
        expect(logged).toHaveBeenCalledOnce();
        for (const id of [space, ours, theirs]) expect(logged).toHaveBeenCalledWith(expect.stringContaining(id));
        expect(fake.cancelled).toEqual([]);
        expect(await isPro(space)).toBe(true);

        // Stripe can't be searched: the payment still counts
        logged.mockClear();
        fake.failNextSearch = true;
        await pay(second);
        expect(logged).toHaveBeenCalledWith(expect.stringContaining("stripe unavailable"));
      } finally {
        logged.mockRestore();
      }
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

    it("failed renewal: Pro stays during the 14-day grace (Stripe's retry window, WCW-D117), then stops; paying restores it", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      fake.update(subId, { status: "past_due" });
      await deliver(event("invoice.payment_failed", { id: "in_1", parent: { subscription_details: { subscription: subId } } }));
      expect(await isPro(space)).toBe(true);
      expect(((await status(owner, space)).subscription as Record<string, unknown>).status).toBe("past_due");

      // day 10: Stripe is still retrying, so Pro stays (it stopped on day 7 before WCW-D117)
      await pool.query("update private.space_subscriptions set past_due_since = now() - interval '10 days' where stripe_subscription_id = $1", [subId]);
      expect(await isPro(space)).toBe(true);
      await pool.query("update private.space_subscriptions set past_due_since = now() - interval '15 days' where stripe_subscription_id = $1", [subId]);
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

    it("cancelled in Stripe's portal with flexible billing (cancel_at, never cancel_at_period_end): Pro shows as ending, and as renewing again once resumed (WCW-272)", async () => {
      const owner = await newUser("Ana");
      const member = await newUser("Ben");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]);
      const subId = await buyPro(owner, space);
      const periodEnd = fake.subs.get(subId)!.items.data[0].current_period_end;
      /** What the app shows after Stripe's event: the status line of everyone in the space, and the payer's own sentence. */
      const shown = async (patch: Partial<StripeSubscriptionLike>) => {
        fake.update(subId, patch);
        expect((await deliver(subEvent("customer.subscription.updated", subId))).body.outcome).toBe("applied");
        const line = (await status(member, space)).line as { renews: boolean; ends_at: string };
        const sub = (await status(owner, space)).subscription as { cancel_at_period_end: boolean; current_period_end: string };
        expect(sub.cancel_at_period_end).toBe(!line.renews);
        expect(sub.current_period_end).toBe(line.ends_at);
        return { renews: line.renews, until: Date.parse(line.ends_at) / 1000 };
      };

      expect(await shown({ cancel_at: periodEnd })).toEqual({ renews: false, until: periodEnd });
      expect(await isPro(space)).toBe(true); // paid for, so it stays on until then
      expect(await shown({ cancel_at: null })).toEqual({ renews: true, until: periodEnd });
      // ends inside this period (a date set by hand in the dashboard): that date, not the period's
      expect(await shown({ cancel_at: periodEnd - 10 * 86400 })).toEqual({ renews: false, until: periodEnd - 10 * 86400 });
      // ends in a later period: this one still renews
      expect(await shown({ cancel_at: periodEnd + 40 * 86400 })).toEqual({ renews: true, until: periodEnd });
      // classic billing sets both
      expect(await shown({ cancel_at: periodEnd, cancel_at_period_end: true })).toEqual({ renews: false, until: periodEnd });

      fake.update(subId, { status: "canceled", ended_at: nowSec() });
      expect((await deliver(subEvent("customer.subscription.deleted", subId))).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(false);
      expect((await status(member, space)).line).toBeNull();
    });

    it("a full refund ends Pro now and stops renewals; a partial refund changes nothing", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const charge = fake.payInvoice(subId);

      expect((await deliver(event("charge.refunded", { ...charge, amount_refunded: 100 }))).body.outcome).toBe("ignored:partial_refund");
      expect(await isPro(space)).toBe(true);
      expect(fake.cancelled).toEqual([]);

      expect((await deliver(refundOf(charge))).body.outcome).toBe("revoked");
      expect(fake.cancelled).toEqual([subId]);
      expect(await isPro(space)).toBe(false);
      expect(((await status(owner, space)).subscription)).toBeNull(); // canceled subscriptions are not shown as current
      const row = (await pool.query("select status, revoked_at is not null r, revoke_reason from private.space_subscriptions where stripe_subscription_id = $1", [subId])).rows[0];
      expect(row).toEqual({ status: "canceled", r: true, revoke_reason: `refund:${charge.id}` });
      // a second payment of the same subscription given back: nothing left to end, and the first reason stays
      const mark = async () => (await pool.query("select revoked_at, revoke_reason from private.space_subscriptions where stripe_subscription_id = $1", [subId])).rows[0];
      const first = await mark();
      expect((await deliver(refundOf(fake.payInvoice(subId)))).body.outcome).toBe("revoked");
      expect(await mark()).toEqual(first);
      expect(fake.cancelled).toEqual([subId]);
    });

    it("one customer, two paid spaces: a refund ends Pro only for the space it paid for (WCW-265)", async () => {
      const owner = await newUser("Ana");
      const older = await newSpace(owner);
      const newer = await newSpace(owner);
      const olderSub = await buyPro(owner, older, "monthly", "EUR", 60);
      const newerSub = await buyPro(owner, newer, "monthly", "EUR", 10);

      // the older space renewed today, after the newer one was bought, and that renewal is refunded
      expect((await deliver(refundOf(fake.payInvoice(olderSub)))).body.outcome).toBe("revoked");
      expect(await isPro(older)).toBe(false);
      expect(await isPro(newer)).toBe(true);
      expect(fake.cancelled).toEqual([olderSub]); // the newer one keeps renewing
      const rows = (await pool.query("select stripe_subscription_id id, status, revoked_at is not null r from private.space_subscriptions where sponsor_id = $1", [owner])).rows;
      expect(rows).toHaveLength(2);
      expect(rows).toEqual(expect.arrayContaining([{ id: olderSub, status: "canceled", r: true }, { id: newerSub, status: "active", r: false }]));

      // and the other way round
      expect((await deliver(refundOf(fake.payInvoice(newerSub)))).body.outcome).toBe("revoked");
      expect(await isPro(newer)).toBe(false);
      expect(fake.cancelled).toEqual([olderSub, newerSub]);
    });

    it("a space paid for twice keeps Pro when one of the two is refunded (/terms#refunds)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      // two checkouts opened before either was paid: the server could not refuse the second
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      await checkout(owner, { space_id: space, plan: "annual", currency: "EUR" });
      const [first, second] = fake.sessions.map(({ p }, i) => fake.pay(p, "active", nowSec() - 60 + i));
      for (const s of [first, second]) expect((await deliver(subEvent("customer.subscription.created", s.id))).body.outcome).toBe("applied");

      expect((await deliver(refundOf(fake.payInvoice(first.id)))).body.outcome).toBe("revoked");
      expect(fake.cancelled).toEqual([first.id]);
      expect(await isPro(space)).toBe(true);
    });

    it("a charge taken twice: giving one back leaves Pro and the subscription on, giving both back ends them (WCW-273)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const [first, second] = [fake.payInvoice(subId), fake.payInvoice(subId)];
      const row = async () => (await pool.query("select status, revoked_at is not null r from private.space_subscriptions where stripe_subscription_id = $1", [subId])).rows[0];

      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const ev = refundOf(second);
      const answer = await deliver(ev);
      const lines = logged.mock.calls.flat();
      logged.mockRestore();
      expect(answer).toMatchObject({ status: 200, body: { outcome: "ignored:period_still_paid" } });
      expect(lines).toEqual([expect.stringMatching(new RegExp(`${ev.id}.*ignored:period_still_paid`))]); // for a person to look at
      expect((await pool.query("select outcome from private.stripe_events where id = $1", [ev.id])).rows).toEqual([{ outcome: "ignored:period_still_paid" }]);
      expect(await isPro(space)).toBe(true);
      expect(await row()).toEqual({ status: "active", r: false });
      expect(fake.cancelled).toEqual([]);

      expect((await deliver(refundOf(first))).body.outcome).toBe("revoked");
      expect(await isPro(space)).toBe(false);
      expect(await row()).toEqual({ status: "canceled", r: true });
      expect(fake.cancelled).toEqual([subId]);
    });

    it("after a full refund only another payment that stands and covers that day keeps Pro (WCW-273)", async () => {
      const bill = (charge: Record<string, unknown>) => fake.bills.get(charge.payment_intent as string)!;
      // what else there is, whether Pro stays, and how it came about: returns the charge that is given back
      const cases: Array<[string, boolean, (sub: string) => Record<string, unknown>]> = [
        ["a second payment on the same invoice", true, (sub) => { const c = fake.payInvoice(sub); fake.payInvoice(sub, { on: c }); return c; }],
        ["another payment, partly given back", true, (sub) => { fake.payInvoice(sub).amount_refunded = 100; return fake.payInvoice(sub); }],
        ["this month, when an old month is given back", true, (sub) => { fake.payInvoice(sub); return fake.payInvoice(sub, { from: -31, to: -1 }); }],
        ["the next invoice, open and unpaid", false, (sub) => { bill(fake.payInvoice(sub, { from: -3, to: 27 })).status = "open"; return fake.payInvoice(sub, { from: -33, to: -3 }); }],
        ["last month, when the renewal is given back", false, (sub) => { fake.payInvoice(sub, { from: -31, to: -1 }); return fake.payInvoice(sub); }],
        ["a month that hasn't begun", false, (sub) => { fake.payInvoice(sub, { from: 29, to: 59 }); return fake.payInvoice(sub); }],
        ["an invoice of zero", false, (sub) => { bill(fake.payInvoice(sub)).payments[0].amount_paid = 0; return fake.payInvoice(sub); }],
        ["a free trial on an invoice paid for something else", false, (sub) => { bill(fake.payInvoice(sub)).lines.data[0].amount = 0; return fake.payInvoice(sub); }],
        ["an invoice paid outside Stripe", false, (sub) => { bill(fake.payInvoice(sub)).payments[0].payment = {}; return fake.payInvoice(sub); }],
        ["the refunded payment itself, before Stripe's copy says so", false, (sub) => ({ ...fake.payInvoice(sub) })],
      ];
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      for (const [what, stays, setUp] of cases) {
        const owner = await newUser("Ana");
        const space = await newSpace(owner);
        const subId = await buyPro(owner, space);
        const { outcome } = (await deliver(refundOf(setUp(subId)))).body;
        expect.soft({ outcome, pro: await isPro(space), cancelled: fake.cancelled.includes(subId) }, what)
          .toEqual(stays ? { outcome: "ignored:period_still_paid", pro: true, cancelled: false } : { outcome: "revoked", pro: false, cancelled: true });
      }
      logged.mockRestore();
    });

    it("one of two charges given back before we hear of the purchase: Pro comes on and stays (WCW-273)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions.at(-1)!.p); // paid at Stripe, and we haven't heard of it yet
      const [first, second] = [fake.payInvoice(sub.id), fake.payInvoice(sub.id)];
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const { outcome } = (await deliver(refundOf(first))).body;
      logged.mockRestore();
      expect(outcome).toBe("ignored:period_still_paid");
      expect((await deliver(subEvent("customer.subscription.created", sub.id))).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(true);
      expect(fake.cancelled).toEqual([]);
      expect((await deliver(refundOf(second))).body.outcome).toBe("revoked");
      expect(await isPro(space)).toBe(false);
    });

    it("Stripe failing halfway through a refund: the retry decides the same (WCW-273)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const [first, second] = [fake.payInvoice(subId), fake.payInvoice(subId)];
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      // the other payment can't be looked up: we don't guess, nothing changes
      const one = refundOf(first);
      fake.failNextPaymentLookup = true;
      const failed = await deliver(one);
      const stillPro = await isPro(space);
      const retried = await deliver(one);
      // both given back: Pro has ended here, the cancel fails, and Stripe takes the next payment before it sends the event again
      const both = { ...refundOf(second), created: nowSec() - 3600 };
      fake.failNextCancel = true;
      const failedCancel = await deliver(both);
      fake.payInvoice(subId);
      const retriedCancel = await deliver(both);
      logged.mockRestore();
      expect(failed.status).toBe(500);
      expect(stillPro).toBe(true);
      expect(retried).toMatchObject({ status: 200, body: { outcome: "ignored:period_still_paid" } });
      expect(failedCancel.status).toBe(500);
      // otherwise Stripe would go on charging for a Pro that is off
      expect(retriedCancel).toMatchObject({ status: 200, body: { outcome: "revoked" } });
      expect(fake.cancelled).toEqual([subId]);
      expect(await isPro(space)).toBe(false);
    });

    it("a refund that overtakes the purchase still ends Pro, and the late purchase doesn't bring it back", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" });
      const sub = fake.pay(fake.sessions.at(-1)!.p); // paid at Stripe, and we haven't heard of it yet
      expect((await deliver(refundOf(fake.payInvoice(sub.id)))).body.outcome).toBe("revoked");
      expect(fake.cancelled).toEqual([sub.id]);
      expect((await deliver(subEvent("customer.subscription.created", sub.id))).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(false);
    });

    it("a full refund that matches no subscription changes nothing and is logged (WCW-265)", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const other = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const otherSub = await buyPro(owner, other);
      const customer = (await store.getCustomer(owner))!;
      const pro = fake.subs.get(subId)!; // the same Stripe account can sell something else
      fake.subs.set("sub_not_ours", { ...pro, id: "sub_not_ours", items: { data: [{ ...pro.items.data[0], price: { ...pro.items.data[0].price, lookup_key: "something_else" } }] } });
      const ofSub = (id: string) => ({ parent: { subscription_details: { subscription: id } } });
      const paid = (pi: string, ...invoices: Record<string, unknown>[]) => {
        fake.invoices.set(pi, invoices);
        return { id: `ch_${pi}`, customer, payment_intent: pi, amount: 499, created: nowSec() };
      };
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        for (const charge of [
          paid("pi_no_invoice"),
          paid("pi_one_off_invoice", { id: "in_x", parent: null }),
          paid("pi_not_our_sub", ofSub("sub_not_ours")),
          paid("pi_two_subs", ofSub(subId), ofSub(otherSub)),
          { ...paid("pi_x"), payment_intent: null },
          { ...paid("pi_guest"), customer: null },
        ]) {
          logged.mockClear();
          const ev = refundOf(charge);
          expect(await deliver(ev), charge.id).toMatchObject({ status: 200, body: { outcome: "rejected:refund_unmatched" } });
          expect(logged, charge.id).toHaveBeenCalledWith(expect.stringContaining(ev.id));
          // found by the query in engineering/BILLING.md, Operations
          expect((await pool.query("select outcome from private.stripe_events where id = $1 and outcome like 'rejected:%'", [ev.id])).rows, charge.id).toEqual([{ outcome: "rejected:refund_unmatched" }]);
        }
      } finally {
        logged.mockRestore();
      }
      expect(await isPro(space)).toBe(true);
      expect(await isPro(other)).toBe(true);
      expect(fake.cancelled).toEqual([]);
      expect((await pool.query("select count(*)::int n from private.space_subscriptions where sponsor_id = $1 and revoked_at is not null", [owner])).rows[0].n).toBe(0);
    });

    it("Stripe unreachable while a refund is looked up: nothing changes, and Stripe's retry finishes it", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const subId = await buyPro(owner, space);
      const ev = refundOf(fake.payInvoice(subId));
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      fake.failNextInvoiceLookup = true;
      expect((await deliver(ev)).status).toBe(500);
      expect(logged).toHaveBeenCalledWith(expect.stringContaining(ev.id));
      expect(await isPro(space)).toBe(true);
      expect(fake.cancelled).toEqual([]);
      // found this time, but cancelling fails: if we took that for done, Stripe would go on charging
      fake.update(subId, { status: "past_due" });
      fake.failNextCancel = true;
      expect((await deliver(ev)).status).toBe(500);
      logged.mockRestore();
      expect(await deliver(ev)).toMatchObject({ status: 200, body: { outcome: "revoked" } });
      expect(await isPro(space)).toBe(false);
      expect(fake.cancelled).toEqual([subId]);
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
        await expect(as(role, uid, "select public.billing_revoke_subscription_for_refund('sub_x', 'x')")).rejects.toThrow(/permission denied/);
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
      // Update card (WCW-D117) opens the card form; an unknown or missing flow opens the portal home
      const withBody = (b: unknown) => portalHandler({ store, stripe: fake, config, userScope })(
        new Request("https://fn.test/billing-portal", { method: "POST", headers: { authorization: `Bearer ${owner}`, "content-type": "application/json" }, body: JSON.stringify(b) }));
      expect((await withBody({ flow: "payment_method_update" })).status).toBe(200);
      expect((await withBody({ flow: "subscription_cancel" })).status).toBe(200);
      expect(fake.portalFlows.slice(-3)).toEqual([undefined, "payment_method_update", undefined]);
    });

    it("CORS only for the app origin", async () => {
      const res = await checkoutHandler({ store, stripe: fake, config, userScope })(
        new Request("https://fn.test", { method: "OPTIONS", headers: { origin: "https://evil.test" } }));
      expect(res.headers.get("access-control-allow-origin")).toBeNull();
    });
  });

  /* ================================================================ price ladder and lifetime (WCW-121, T-061) */
  describe("price ladder and founding lifetime", () => {
    const ladder: BillingConfig = { ...config, ladder: true };

    it("without the ladder, only monthly and annual at launch prices are on sale", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      expect((await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" })).status).toBe(400);
      expect((await checkout(owner, { space_id: space, plan: "foundingAnnual", currency: "EUR" })).status).toBe(400);
      expect((await checkout(owner, { space_id: space, plan: "annual", currency: "EUR" })).status).toBe(200);
      expect(fake.sessions.at(-1)!.p).toMatchObject({ mode: "subscription", priceId: "price_wcw_pro_annual_eur" });
    });

    it("with the ladder, each plan maps to its own price; founding yearly is the launch yearly price", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const want: Record<string, string> = {
        monthly: "price_wcw_pro_monthly_v2_czk", annual: "price_wcw_pro_annual_v2_czk",
        foundingAnnual: "price_wcw_pro_annual_czk", lifetime: "price_wcw_pro_lifetime_early_czk",
      };
      for (const [plan, price] of Object.entries(want)) {
        expect((await checkout(owner, { space_id: space, plan, currency: "CZK" }, ladder)).status).toBe(200);
        expect(fake.sessions.at(-1)!.p.priceId).toBe(price);
        expect(fake.sessions.at(-1)!.p.mode).toBe(plan === "lifetime" ? "payment" : "subscription");
      }
    });

    it("US dollars (WCW-D89): ladder prices only, stored like any other", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const soldBefore = (await store.foundingStatus()).annual_sold;
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "USD" })).status).toBe(400); // no launch USD price
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "GBP" }, ladder)).status).toBe(400);
      const want: Record<string, string> = {
        monthly: "price_wcw_pro_monthly_v2_usd", annual: "price_wcw_pro_annual_v2_usd",
        foundingAnnual: "price_wcw_pro_annual_usd", lifetime: "price_wcw_pro_lifetime_early_usd",
      };
      for (const [plan, price] of Object.entries(want)) {
        expect((await checkout(owner, { space_id: space, plan, currency: "USD" }, ladder)).status).toBe(200);
        expect(fake.sessions.at(-1)!.p.priceId).toBe(price);
      }
      await checkout(owner, { space_id: space, plan: "foundingAnnual", currency: "USD" }, ladder);
      const sub = fake.pay(fake.sessions.at(-1)!.p);
      expect((await deliver(event("checkout.session.completed", { id: "cs_usd", mode: "subscription", subscription: sub.id }))).body.outcome).toBe("applied");
      expect((await status(owner, space)).subscription).toMatchObject({ interval: "year", currency: "USD", unit_amount_minor: 3999 });
      expect((await store.foundingStatus()).annual_sold).toBe(soldBefore + 1); // USD founding yearly counts as a founding place
    });

    it("lifetime early-bird (WCW-D89): the server's count picks the price, never the browser", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const f = await store.foundingStatus();
      const run = async (sold: number, currency: string) => {
        const st: BillingStore = { ...store, foundingStatus: async () => ({ ...f, lifetime_sold: sold, lifetime_open: sold < 300 }) };
        const res = await checkoutHandler({ store: st, stripe: fake, config: ladder, userScope })(new Request("https://fn.test/billing-checkout", {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${owner}` },
          body: JSON.stringify({ space_id: space, plan: "lifetime", currency, lifetime_sold: 0 }) }));
        return { status: res.status, price: fake.sessions.at(-1)?.p.priceId };
      };
      expect(await run(0, "EUR")).toEqual({ status: 200, price: "price_wcw_pro_lifetime_early_eur" });
      expect(await run(99, "CZK")).toEqual({ status: 200, price: "price_wcw_pro_lifetime_early_czk" });
      expect(await run(100, "USD")).toEqual({ status: 200, price: "price_wcw_pro_lifetime_usd" });
      expect(await run(299, "EUR")).toEqual({ status: 200, price: "price_wcw_pro_lifetime_eur" });
      expect((await run(300, "EUR")).status).toBe(409);
    });

    it("a ladder subscription is stored like any other", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "annual", currency: "EUR" }, ladder);
      const sub = fake.pay(fake.sessions.at(-1)!.p);
      expect((await deliver(event("checkout.session.completed", { id: "cs_x", mode: "subscription", subscription: sub.id }))).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(true);
      expect((await status(owner, space)).subscription).toMatchObject({ interval: "year", unit_amount_minor: 5999 });
    });

    it("lifetime: Pro only after the verified webhook, re-read from Stripe, with no end date", async () => {
      const owner = await newUser("Ana");
      const member = await newUser("Ben");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]);
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, ladder);
      const cs = fake.payOnce(fake.sessions.at(-1)!.p);
      expect(await isPro(space)).toBe(false); // paid at Stripe, no webhook yet

      // the event body is not trusted: a forged amount or space is ignored, the API copy wins
      const d = await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment", amount_total: 1, metadata: { wcw_space_id: "forged" } }));
      expect(d.body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(true);
      expect(await status(member, space)).toMatchObject({ pro: true, lifetime: true });
      const row = (await pool.query("select amount_minor, currency, space_id from private.space_lifetime_passes where stripe_checkout_session_id = $1", [cs.id])).rows[0];
      expect(row).toMatchObject({ amount_minor: "9900", currency: "EUR", space_id: space }); // early-bird (WCW-D89)

      // the same session again changes nothing; the space can't be bought twice; another space can (WCW-D120 M2 b)
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("duplicate");
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }, ladder)).status).toBe(409);
      const other = await newSpace(owner);
      const again = await checkout(owner, { space_id: other, plan: "monthly", currency: "EUR" }, ladder);
      expect(again.status).toBe(200);
    });

    it("lifetime: an unpaid (delayed) payment grants nothing until it succeeds", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, ladder);
      const cs = fake.payOnce(fake.sessions.at(-1)!.p, "unpaid");
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("ignored:unpaid");
      expect(await isPro(space)).toBe(false);
      fake.checkoutSessions.set(cs.id, { ...cs, payment_status: "paid" });
      expect((await deliver(event("checkout.session.async_payment_succeeded", { id: cs.id, mode: "payment" }))).body.outcome).toBe("applied");
      expect(await isPro(space)).toBe(true);
    });

    it("lifetime: a full refund ends Pro at once and never touches a subscription", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, ladder);
      const cs = fake.payOnce(fake.sessions.at(-1)!.p);
      await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }));
      const customer = (await store.getCustomer(owner))!;
      expect((await deliver(event("charge.refunded", { id: "ch_1", refunded: false, customer, payment_intent: cs.payment_intent, created: nowSec() }))).body.outcome).toBe("ignored:partial_refund");
      expect(await isPro(space)).toBe(true);
      const d = await deliver(event("charge.refunded", { id: "ch_1", refunded: true, customer, payment_intent: cs.payment_intent, created: nowSec() }));
      expect(d.body.outcome).toBe("revoked:lifetime");
      expect(await isPro(space)).toBe(false);
      expect(fake.cancelled).toHaveLength(0);
    });

    it("lifetime refused for a personal space, a stranger's space or a Stripe price that isn't ours", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, ladder);
      const cs = fake.payOnce(fake.sessions.at(-1)!.p);
      fake.checkoutSessions.set(cs.id, { ...cs, line_items: { data: [{ price: { id: "price_other", lookup_key: "something_else", currency: "eur", unit_amount: 100, recurring: null } }] } });
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("ignored:not_pro_price");
      const personal = (await pool.query("select id from public.spaces where owner_id = $1 and kind = 'personal'", [owner])).rows[0].id;
      fake.checkoutSessions.set(cs.id, { ...cs, metadata: { wcw_space_id: personal, wcw_sponsor_id: owner } });
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("rejected:personal_space");
      expect(await isPro(space)).toBe(false);
    });

    it("founding offers close at their cap; the counts are public, the passes are not", async () => {
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const f = await store.foundingStatus();
      expect(f).toMatchObject({ annual_open: true, lifetime_open: true });
      const anon = (await as<{ r: { lifetime_cap: number } }>("anon", null, "select public.billing_founding_status() as r"))[0].r;
      expect(anon.lifetime_cap).toBe(300);
      await expect(as("authenticated", owner, "select * from private.space_lifetime_passes")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", owner, "select public.billing_apply_lifetime('{}'::jsonb)")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", owner, "select public.billing_revoke_lifetime_for_refund('pi_x', 'x')")).rejects.toThrow(/permission denied/);

      const closed: BillingStore = { ...store, foundingStatus: async () => ({ ...f, annual_open: false, lifetime_open: false }) };
      for (const plan of ["lifetime", "foundingAnnual"]) {
        const res = await checkoutHandler({ store: closed, stripe: fake, config: ladder, userScope })(new Request("https://fn.test/billing-checkout", {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${owner}` },
          body: JSON.stringify({ space_id: space, plan, currency: "EUR" }) }));
        expect(res.status).toBe(409);
      }
      expect(fake.sessions).toHaveLength(0);
    });
  });
  /* ================================================================ Gift Pro (WCW-165) */
  describe("gift pro", () => {
    const gifts: BillingConfig = { ...config, ladder: true, gifts: true };
    async function giftCheckout(token: string | null, body: unknown, cfg: BillingConfig = gifts) {
      const res = await giftCheckoutHandler({ store, stripe: fake, config: cfg, userScope })(
        new Request("https://fn.test/billing-gift", {
          method: "POST",
          headers: { "content-type": "application/json", origin: config.appOrigin, ...(token ? { authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify(body),
        }));
      return { status: res.status, body: (await res.json()) as { url?: string; error?: string; message?: string } };
    }
    const myGifts = async (uid: string) =>
      (await as<{ r: Array<{ code: string; kind: string; redeemed: boolean; refunded: boolean; amount_minor: number; currency: string }> }>(
        "authenticated", uid, "select public.my_gifts() as r"))[0].r;
    const redeem = async (uid: string, code: string, space: string) =>
      (await as<{ r: { ok: boolean; error?: string; kind?: string; pro_until?: string | null } }>(
        "authenticated", uid, "select public.redeem_gift($1, $2) as r", [code, space]))[0].r;
    /** Buyer pays a gift and Stripe confirms it; returns the code the buyer sees. */
    async function buyGift(buyer: string, kind: "year" | "lifetime", currency = "EUR") {
      const r = await giftCheckout(buyer, { kind, currency });
      expect(r.status).toBe(200);
      const cs = fake.payGift(fake.giftSessions.at(-1)!.p);
      const d = await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }));
      expect(d.body.outcome).toBe("applied");
      const code = (await pool.query("select code from private.pro_gifts where stripe_checkout_session_id = $1", [cs.id])).rows[0].code as string;
      expect((await myGifts(buyer)).map((g) => g.code)).toContain(code);
      return { cs, code };
    }

    /** Stripe's event about a payment the cardholder questions at their bank. */
    const dispute = (id: string, pi: string, type = "created", state = "needs_response") =>
      event(`charge.dispute.${type}`, { id, charge: `ch_${id}`, payment_intent: pi, amount: 100, status: state, created: nowSec() });

    it("is off until the founder switches gifts on", async () => {
      const buyer = await newUser("Gran");
      expect((await giftCheckout(buyer, { kind: "year", currency: "EUR" }, { ...config, ladder: true })).status).toBe(404);
      expect(fake.giftSessions).toHaveLength(0);
    });

    it("refuses signed-out callers and bad input", async () => {
      const buyer = await newUser("Gran");
      expect((await giftCheckout(null, { kind: "year", currency: "EUR" })).status).toBe(401);
      expect((await giftCheckout("not-a-user", { kind: "year", currency: "EUR" })).status).toBe(401);
      expect((await giftCheckout(buyer, { kind: "month", currency: "EUR" })).status).toBe(400);
      expect((await giftCheckout(buyer, { kind: "year", currency: "GBP" })).status).toBe(400);
      expect(fake.giftSessions).toHaveLength(0);
    });

    it("buy → code → redeem → Pro for 365 days for everyone in that space", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const member = await newUser("Ben");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]);

      const r = await giftCheckout(buyer, { kind: "year", currency: "CZK" });
      expect(r.status).toBe(200);
      const { p, key } = fake.giftSessions[0];
      expect(p).toMatchObject({ priceId: "price_wcw_gift_year_czk", buyerId: buyer, kind: "year" });
      expect(p.successUrl).toBe(`${config.appOrigin}/app/gift?checkout=success`);
      expect(key).toContain(buyer);

      // paid at Stripe but no webhook yet: no gift, nothing to redeem
      const cs = fake.payGift(p);
      expect(await myGifts(buyer)).toHaveLength(0);
      // the event body is not trusted: a forged kind is ignored, the API copy wins
      const d = await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment", metadata: { wcw_gift: "lifetime" } }));
      expect(d.body.outcome).toBe("applied");
      const [g] = await myGifts(buyer);
      expect(g).toMatchObject({ kind: "year", redeemed: false, refunded: false, currency: "CZK" });
      expect(Number(g.amount_minor)).toBe(79900);
      expect(g.code).toMatch(/^[A-HJ-NP-Z2-9]{12}$/);
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("duplicate");

      expect(await isPro(space)).toBe(false);
      // typed with dashes, spaces and lower case still works
      const typed = `${g.code.slice(0, 4)}-${g.code.slice(4, 8)} ${g.code.slice(8)}`.toLowerCase();
      const res = await redeem(owner, typed, space);
      expect(res).toMatchObject({ ok: true, kind: "year" });
      const days = (new Date(res.pro_until!).getTime() - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(364.9);
      expect(days).toBeLessThan(365.1);
      expect(await isPro(space)).toBe(true);
      // the giver is not added to the space (WCW-194, /terms#gift)
      expect((await pool.query("select count(*)::int n from public.space_members where space_id = $1 and user_id = $2", [space, buyer])).rows[0].n).toBe(0);
      const st = await status(member, space);
      expect(st).toMatchObject({ pro: true, lifetime: false, member_cap: 8 });
      expect(st.line).toMatchObject({ kind: "gift", payer: null, you_pay: false, renews: false });
      expect((await myGifts(buyer))[0]).toMatchObject({ redeemed: true });

      // used once only; the space can't also be bought while the gift runs
      const other = await newSpace(owner);
      await expect(redeem(owner, g.code, other)).rejects.toThrow(/already used/);
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }, gifts)).status).toBe(409);
      // the year ends: back to Free, people and data stay
      await pool.query("update private.pro_gifts set pro_until = now() - interval '1 second' where code = $1", [g.code]);
      expect(await isPro(space)).toBe(false);
      expect((await status(member, space)).line).toBeNull();
    });

    it("lifetime gift: early-bird price by the server's count, no end date, takes a founding place", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const before = (await store.foundingStatus()).lifetime_sold;
      const { code } = await buyGift(buyer, "lifetime", "USD");
      expect(fake.giftSessions[0].p.priceId).toBe("price_wcw_pro_lifetime_early_usd");
      expect((await store.foundingStatus()).lifetime_sold).toBe(before + 1);
      expect(await redeem(owner, code, space)).toMatchObject({ ok: true, kind: "lifetime", pro_until: null });
      expect(await status(owner, space)).toMatchObject({ pro: true, lifetime: true });
      expect((await status(owner, space)).line).toMatchObject({ kind: "gift", ends_at: null });
      // no pass row: the buyer is not a sponsor and may still pay for their own space
      const own = await newSpace(buyer);
      expect((await checkout(buyer, { space_id: own, plan: "monthly", currency: "EUR" }, gifts)).status).toBe(200);
    });

    it("full refund: an unused gift stops working; a used one ends Pro at once", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      const customer = async () => (await store.getCustomer(buyer))!;

      const a = await buyGift(buyer, "year");
      const ra = await deliver(event("charge.refunded", { id: "ch_a", refunded: true, customer: await customer(), payment_intent: a.cs.payment_intent, created: nowSec() }));
      expect(ra.body.outcome).toBe("revoked:gift");
      expect((await myGifts(buyer)).find((g) => g.code === a.code)).toMatchObject({ refunded: true });
      expect(await redeem(owner, a.code, space)).toMatchObject({ ok: false, error: "bad_code" });
      expect(await isPro(space)).toBe(false);

      const b = await buyGift(buyer, "year");
      expect(await redeem(owner, b.code, space)).toMatchObject({ ok: true });
      expect(await isPro(space)).toBe(true);
      expect((await deliver(event("charge.refunded", { id: "ch_b", refunded: false, customer: await customer(), payment_intent: b.cs.payment_intent, created: nowSec() }))).body.outcome).toBe("ignored:partial_refund");
      expect(await isPro(space)).toBe(true);
      expect((await deliver(event("charge.refunded", { id: "ch_b", refunded: true, customer: await customer(), payment_intent: b.cs.payment_intent, created: nowSec() }))).body.outcome).toBe("revoked:gift");
      expect(await isPro(space)).toBe(false);
      expect(fake.cancelled).toHaveLength(0);

      // a refunded lifetime gift gives its founding place back
      const before = (await store.foundingStatus()).lifetime_sold;
      const c = await buyGift(buyer, "lifetime");
      expect((await store.foundingStatus()).lifetime_sold).toBe(before + 1);
      await deliver(event("charge.refunded", { id: "ch_c", refunded: true, customer: await customer(), payment_intent: c.cs.payment_intent, created: nowSec() }));
      expect((await store.foundingStatus()).lifetime_sold).toBe(before);
    });

    it("dispute (chargeback, issue 353): ends an unused gift, a used gift and a lifetime pass; a subscription is left alone", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const space = await newSpace(owner);

      const a = await buyGift(buyer, "year");
      expect((await deliver(dispute("dp_a", a.cs.payment_intent as string))).body.outcome).toBe("revoked:gift");
      expect(await redeem(owner, a.code, space)).toMatchObject({ ok: false, error: "bad_code" });

      const b = await buyGift(buyer, "year");
      expect(await redeem(owner, b.code, space)).toMatchObject({ ok: true });
      expect(await isPro(space)).toBe(true);
      expect((await deliver(dispute("dp_b", b.cs.payment_intent as string))).body.outcome).toBe("revoked:gift");
      expect(await isPro(space)).toBe(false);

      const other = await newSpace(owner);
      await checkout(owner, { space_id: other, plan: "lifetime", currency: "EUR" }, gifts);
      const cs = fake.payOnce(fake.sessions.at(-1)!.p);
      await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }));
      expect(await isPro(other)).toBe(true);
      expect((await deliver(dispute("dp_c", cs.payment_intent as string))).body.outcome).toBe("revoked:lifetime");
      expect(await isPro(other)).toBe(false);

      // a disputed subscription renewal is not a one-time purchase: nothing is cancelled here
      expect((await deliver(dispute("dp_d", "pi_subscription_renewal"))).body.outcome).toBe("ignored:not_one_time");
      expect(fake.cancelled).toHaveLength(0);
    });

    it("given back in full before the purchase reached us: neither the lifetime pass nor the gift is stored (WCW-272)", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const space = await newSpace(owner);
      await checkout(owner, { space_id: space, plan: "lifetime", currency: "EUR" }, gifts);
      const pass = fake.payOnce(fake.sessions.at(-1)!.p);
      await giftCheckout(buyer, { kind: "lifetime", currency: "EUR" });
      const gift = fake.payGift(fake.giftSessions.at(-1)!.p);
      const places = (await store.foundingStatus()).lifetime_sold;
      for (const cs of [pass, gift]) {
        fake.refunded.add(cs.payment_intent as string);
        for (const type of ["checkout.session.completed", "checkout.session.async_payment_succeeded"]) {
          expect((await deliver(event(type, { id: cs.id, mode: "payment" }))).body.outcome, `${cs.id} ${type}`).toBe("ignored:refunded");
        }
      }
      expect(await isPro(space)).toBe(false);
      expect(await myGifts(buyer)).toHaveLength(0);
      expect((await store.foundingStatus()).lifetime_sold).toBe(places); // no founding place taken
      // the space can still be bought
      expect((await checkout(owner, { space_id: space, plan: "monthly", currency: "EUR" }, gifts)).status).toBe(200);
    });

    it("a bank that only asks a question (an inquiry) ends nothing; the pass and the gift end once the money is taken (WCW-272)", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const withGift = await newSpace(owner);
      const withPass = await newSpace(owner);
      const gift = await buyGift(buyer, "year");
      expect(await redeem(owner, gift.code, withGift)).toMatchObject({ ok: true });
      await checkout(owner, { space_id: withPass, plan: "lifetime", currency: "EUR" }, gifts);
      const pass = fake.payOnce(fake.sessions.at(-1)!.p);
      await deliver(event("checkout.session.completed", { id: pass.id, mode: "payment" }));

      for (const [id, space, pi, ended] of [
        ["dp_gift", withGift, gift.cs.payment_intent as string, "revoked:gift"],
        ["dp_pass", withPass, pass.payment_intent as string, "revoked:lifetime"],
      ]) {
        expect((await deliver(dispute(id, pi, "created", "warning_needs_response"))).body.outcome, id).toBe("ignored:inquiry");
        // answered, and the bank leaves it there
        expect((await deliver(dispute(id, pi, "closed", "warning_closed"))).body.outcome, id).toBe("ignored:type");
        expect(await isPro(space), id).toBe(true);
        // or it becomes a chargeback after all: no second "created", only the money leaving
        expect((await deliver(dispute(id, pi, "funds_withdrawn"))).body.outcome, id).toBe(ended);
        expect(await isPro(space), id).toBe(false);
      }
      expect((await deliver(dispute("dp_sub", "pi_subscription_renewal", "funds_withdrawn"))).body.outcome).toBe("ignored:not_one_time");
      expect(fake.cancelled).toHaveLength(0);
    });

    it("redeem rules: owner or admin, shared space, not already Pro; guessing is limited", async () => {
      const buyer = await newUser("Gran");
      const owner = await newUser("Ana");
      const member = await newUser("Ben");
      const stranger = await newUser("Eve");
      const space = await newSpace(owner);
      const tok = (await as<{ t: string }>("authenticated", owner, "select public.create_invitation($1) as t", [space]))[0].t;
      await as("authenticated", member, "select public.claim_invitation($1)", [tok]);
      const { code } = await buyGift(buyer, "year");

      await expect(redeem(stranger, code, space)).rejects.toThrow(/Not allowed/);
      await expect(redeem(member, code, space)).rejects.toThrow(/owner or an admin/);
      const personal = (await pool.query("select id from public.spaces where owner_id = $1 and kind = 'personal'", [owner])).rows[0].id;
      await expect(redeem(owner, code, personal)).rejects.toThrow(/shared spaces/);
      await buyPro(owner, space);
      await expect(redeem(owner, code, space)).rejects.toThrow(/already has Pro/);
      expect((await myGifts(buyer))[0]).toMatchObject({ redeemed: false }); // still usable elsewhere

      // ten wrong codes in an hour, then even the right one waits
      const other = await newSpace(stranger);
      for (let i = 0; i < 10; i++) expect(await redeem(stranger, "AAAA-BBBB-CCCC", other)).toMatchObject({ ok: false, error: "bad_code" });
      await expect(redeem(stranger, code, other)).rejects.toThrow(/Too many tries/);
    });

    it("ignored when the price isn't a gift price, unpaid, or the customer isn't the buyer's", async () => {
      const buyer = await newUser("Gran");
      const r = await giftCheckout(buyer, { kind: "year", currency: "EUR" });
      expect(r.status).toBe(200);
      const p = fake.giftSessions.at(-1)!.p;
      const unpaid = fake.payGift(p, "unpaid");
      expect((await deliver(event("checkout.session.completed", { id: unpaid.id, mode: "payment" }))).body.outcome).toBe("ignored:unpaid");
      const cs = fake.payGift(p);
      // kind says year but the price is a lifetime price: ignored
      fake.checkoutSessions.set(cs.id, { ...cs, line_items: { data: [{ price: { id: "price_x", lookup_key: "wcw_pro_lifetime_eur", currency: "eur", unit_amount: 14900, recurring: null } }] } });
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("ignored:not_gift_price");
      fake.checkoutSessions.set(cs.id, { ...cs, customer: "cus_someone_else" });
      expect((await deliver(event("checkout.session.completed", { id: cs.id, mode: "payment" }))).body.outcome).toBe("rejected:customer_mismatch");
      expect(await myGifts(buyer)).toHaveLength(0);
    });

    it("clients can't read gifts or call the webhook functions; buyers see only their own", async () => {
      const buyer = await newUser("Gran");
      const other = await newUser("Eve");
      await buyGift(buyer, "year");
      await expect(as("authenticated", buyer, "select * from private.pro_gifts")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", buyer, "select public.billing_apply_gift('{}'::jsonb)")).rejects.toThrow(/permission denied/);
      await expect(as("authenticated", buyer, "select public.billing_revoke_gift_for_refund('pi_x', 'x')")).rejects.toThrow(/permission denied/);
      await expect(as("anon", null, "select public.my_gifts()")).rejects.toThrow(/permission denied/);
      expect(await myGifts(other)).toHaveLength(0);
    });
  });
});
