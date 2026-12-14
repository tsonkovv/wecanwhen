"use client";
import { useEffect, useState } from "react";
import {
  billingEnv,
  createCheckout,
  createPortal,
  PRO_PRICE_LABELS,
  type BillingCurrency,
  type Plan,
} from "@/lib/billing";
import { PLAN_LIMITS } from "@/lib/domain/entitlements";

/** Set by the cloud sign-in (WCW-018). Until then the purchase form is not shown. */
export interface CloudBillingSession {
  accessToken: string;
  /** Shared spaces where the signed-in person is owner or admin. */
  upgradableSpaces: { id: string; name: string }[];
  /** True if this person already pays for Pro somewhere (shows Manage billing). */
  isSponsor: boolean;
}

const PER_MONTH: Record<BillingCurrency, string> = { EUR: "≈ €3.33", CZK: "≈ 67 Kč" };

export function ProOffer({ session = null }: { session?: CloudBillingSession | null }) {
  const env = billingEnv();
  const [currency, setCurrency] = useState<BillingCurrency>("EUR");
  const [plan, setPlan] = useState<Plan>("annual");
  const [spaceId, setSpaceId] = useState(session?.upgradableSpaces[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returned, setReturned] = useState<"success" | "cancelled" | null>(null);

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("checkout");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once after hydration (static export has no request)
    if (c === "success" || c === "cancelled") setReturned(c);
    if (navigator.language?.toLowerCase().startsWith("cs")) setCurrency("CZK");
  }, []);

  const p = PRO_PRICE_LABELS[currency];
  const canBuy = env.enabled && !!session && !!spaceId;

  async function go(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    try {
      window.location.assign(await fn());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {returned === "success" && (
        <div className="notice" role="status">
          Thanks! Stripe has your payment. Pro switches on as soon as Stripe confirms it, usually within a minute. You will get a receipt by email.
        </div>
      )}
      {returned === "cancelled" && <div className="notice" role="status">Checkout was cancelled. You have not been charged.</div>}

      <div className="chips" role="group" aria-label="Currency">
        {(["EUR", "CZK"] as const).map((c) => (
          <button key={c} type="button" className="chip" aria-pressed={currency === c} onClick={() => setCurrency(c)}>{c === "EUR" ? "€ EUR" : "Kč CZK"}</button>
        ))}
      </div>

      <div className="stack" role="radiogroup" aria-label="Billing period">
        <button type="button" role="radio" aria-checked={plan === "annual"} className={`card stack ${plan === "annual" ? "bg-shared" : ""}`} onClick={() => setPlan("annual")} style={{ textAlign: "left" }}>
          <span className="row-between"><strong>Annual</strong><strong>{p.annual} / year</strong></span>
          <span className="caption">{PER_MONTH[currency]} a month. Charged once a year until you cancel. Save 33% vs monthly.</span>
        </button>
        <button type="button" role="radio" aria-checked={plan === "monthly"} className={`card stack ${plan === "monthly" ? "bg-shared" : ""}`} onClick={() => setPlan("monthly")} style={{ textAlign: "left" }}>
          <span className="row-between"><strong>Monthly</strong><strong>{p.monthly} / month</strong></span>
          <span className="caption">Charged every month until you cancel.</span>
        </button>
      </div>

      {canBuy && session.upgradableSpaces.length > 1 && (
        <label className="field">
          <span>Space to upgrade</span>
          <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)}>
            {session.upgradableSpaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}

      {canBuy ? (
        <button className="btn block" disabled={busy} onClick={() => go(() => createCheckout(env, session.accessToken, spaceId, plan, currency))}>
          {busy ? "Opening secure checkout…" : `Continue to payment · ${plan === "annual" ? p.annual : p.monthly}`}
        </button>
      ) : (
        <button className="btn block" disabled aria-describedby="billing-note">{env.enabled ? "Sign in to upgrade a shared space" : "Coming soon"}</button>
      )}
      {env.enabled && session?.isSponsor && (
        <button className="btn secondary block" disabled={busy} onClick={() => go(() => createPortal(env, session.accessToken))}>Manage billing</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <div className="caption stack" id="billing-note">
        {!env.enabled && <p>Pro isn’t on sale yet. Everything you use today is free and stays free: shared spaces, Find time, polls, shopping, tasks and splitting costs.</p>}
        <p>Payment is handled by Stripe. The final price, including any VAT, is shown before you pay. Renews automatically until you cancel.</p>
        <p>Cancel any time in Manage billing. Pro stays on until the end of the period you paid for, then the space returns to Free. Nobody is removed and nothing is deleted; you just can’t add people beyond {PLAN_LIMITS.free.membersPerSharedSpace} until you renew.</p>
        <p>Pro covers one shared space you choose. Your personal space is always free.</p>
      </div>
    </div>
  );
}
