"use client";
import { useEffect } from "react";
import { updateBadge } from "@/lib/iconBadge";
import { getState, useAppState } from "@/lib/store";

/**
 * Keeps the app icon's days-to-together number current (WCW-207): on every change to
 * plans or free times, when the app comes back to the front, and once an hour while open.
 * A Home Screen app can't run while closed, so the number is the one from the last open.
 */
export function BadgeWatch() {
  const s = useAppState();
  useEffect(() => { updateBadge(s); }, [s]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") updateBadge(getState()); };
    document.addEventListener("visibilitychange", again);
    const t = setInterval(again, 3_600_000);
    return () => { document.removeEventListener("visibilitychange", again); clearInterval(t); };
  }, []);
  return null;
}
