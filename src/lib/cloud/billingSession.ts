"use client";
/**
 * Builds the Pro purchase form's session from the signed-in account (WCW-010).
 * Reads only what row-level security already shows this person: their own
 * memberships and the server-computed billing status of those spaces.
 */
import { useEffect, useState } from "react";
import type { CloudBillingSession } from "@/components/app/ProOffer";
import { billingEnv, memberSpaces, paymentProblems, sponsoredSpaces, upgradableSpaces, type SpaceBillingStatus, type SpaceRow } from "@/lib/billing";
import { setPaymentProblems, setProLines, setProSpaces } from "@/lib/proSpaces";
import { useAccount } from "./auth";
import { cloud } from "./client";
import { tr } from "../i18n";

export interface BillingSessionState {
  /** False until the account and its spaces have been read (or there is no account). */
  ready: boolean;
  signedIn: boolean;
  session: CloudBillingSession | null;
  /** Names of spaces this person belongs to that have Pro now. */
  proSpaces: { id: string; name: string }[];
  error: string | null;
}

type MemberRow = { role: string; spaces: { id: string; name: string; kind: string; archived_at: string | null } | null };

export async function loadBilling(uid: string, accessToken: string, email?: string | null): Promise<Omit<BillingSessionState, "ready" | "signedIn">> {
  const c = await cloud();
  if (!c) return { session: null, proSpaces: [], error: null };
  const { data, error } = await c.from("space_members").select("role, spaces!inner(id, name, kind, archived_at)").eq("user_id", uid);
  if (error) throw error;
  const rows: SpaceRow[] = ((data ?? []) as unknown as MemberRow[])
    .filter((m) => m.spaces && m.spaces.kind !== "personal")
    .map((m) => ({ id: m.spaces!.id, name: m.spaces!.name, kind: m.spaces!.kind, archived: !!m.spaces!.archived_at, role: m.role }));
  const status = new Map<string, SpaceBillingStatus>();
  await Promise.all(
    rows.map(async (r) => {
      const { data: s, error: e } = await c.rpc("space_billing_status", { p_space: r.id });
      if (!e && s) status.set(r.id, s as SpaceBillingStatus);
    }),
  );
  const isSponsor = [...status.values()].some((s) => s.is_sponsor);
  setProSpaces(rows.filter((r) => status.get(r.id)?.pro).map((r) => r.id));
  setProLines(new Map([...status].flatMap(([id, s]) => (s.line ? [[id, s.line] as const] : []))));
  setPaymentProblems(paymentProblems(rows, status));
  return {
    session: { accessToken, upgradableSpaces: upgradableSpaces(rows, status), isSponsor, sponsoredSpaces: sponsoredSpaces(rows, status), memberSpaces: memberSpaces(rows, status), email: email ?? null },
    proSpaces: rows.filter((r) => status.get(r.id)?.pro).map((r) => ({ id: r.id, name: r.name })),
    error: null,
  };
}

/**
 * @param refreshKey change it to read again (e.g. while waiting for Stripe to confirm a payment).
 */
export function useBillingSession(refreshKey = 0): BillingSessionState {
  const { ready, session } = useAccount();
  const enabled = billingEnv().enabled;
  const uid = session?.user.id ?? null;
  const token = session?.access_token ?? null;
  const email = session?.user.email ?? null;
  const [state, setState] = useState<BillingSessionState>({ ready: false, signedIn: false, session: null, proSpaces: [], error: null });

  useEffect(() => {
    if (!ready) return;
    if (!enabled || !uid || !token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- derived from the external auth store
      setState({ ready: true, signedIn: !!uid, session: null, proSpaces: [], error: null });
      return;
    }
    let live = true;
    loadBilling(uid, token, email)
      .then((r) => live && setState({ ready: true, signedIn: true, ...r }))
      .catch(() => live && setState({ ready: true, signedIn: true, session: null, proSpaces: [], error: tr("Your spaces could not be loaded. Check your connection and try again.") }));
    return () => {
      live = false;
    };
  }, [ready, enabled, uid, token, email, refreshKey]);

  return state;
}
