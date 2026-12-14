"use client";
import { useEffect } from "react";
import { useAccount } from "@/lib/cloud/auth";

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
  return null;
}
