"use client";
import { useEffect } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { setPaymentProblems, setProLines, setProSpaces } from "@/lib/proSpaces";
import { useAppState } from "@/lib/store";

// Sync code loads beside the first paint, not in it. The download starts at
// mount, well before the account session is known, so it is ready in time.
let syncModule: Promise<typeof import("@/lib/cloud/sync")> | null = null;
const loadSync = () => (syncModule ??= import("@/lib/cloud/sync"));

/** Starts or stops multi-device sync when the account session changes. Renders nothing. */
export function CloudSync() {
  const { ready, session } = useAccount();
  useEffect(() => {
    void loadSync().catch(() => { syncModule = null; });
  }, []);
  useEffect(() => {
    if (ready) void loadSync().then((m) => m.onSession(session)).catch(() => { syncModule = null; });
  }, [ready, session]);
  // Which spaces have Pro, so adding people follows the paid limit (WCW-010).
  // Read even while checkout is off: the server can grant Pro without Stripe
  // (founder access, WCW-081), and asking is a plain member-only RPC.
  const uid = session?.user.id ?? null;
  const token = session?.access_token ?? null;
  useEffect(() => {
    if (!ready) return;
    if (!uid || !token) {
      setProSpaces([]);
      setPaymentProblems([]);
      return setProLines(new Map());
    }
    void import("@/lib/cloud/billingSession").then((m) => m.loadBilling(uid, token)).catch(() => {});
  }, [ready, uid, token]);
  // Free Pro trials (WCW-065): read each shared space's trial once per sign-in,
  // so Today, to-dos and the timeline unlock without opening the Pro page first.
  const s = useAppState();
  const shared = (s?.spaces ?? []).filter((x) => x.kind !== "personal").map((x) => x.id).join(",");
  useEffect(() => {
    if (!ready || !uid || !shared) return;
    void import("@/lib/cloud/proExperiment")
      .then((m) => { if (m.proExperimentBuildFlag) for (const id of shared.split(",")) void m.loadExperimentState(id).catch(() => {}); })
      .catch(() => {});
  }, [ready, uid, shared]);
  return null;
}
