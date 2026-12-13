"use client";
import { useEffect } from "react";
import { useAccount } from "@/lib/cloud/auth";
import { onSession } from "@/lib/cloud/sync";

/** Starts or stops multi-device sync when the account session changes. Renders nothing. */
export function CloudSync() {
  const { ready, session } = useAccount();
  useEffect(() => {
    if (ready) void onSession(session);
  }, [ready, session]);
  return null;
}
