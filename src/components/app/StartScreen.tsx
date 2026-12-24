"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getPrefs, isOn } from "@/lib/prefs";
import { useAppState } from "@/lib/store";

const TARGET = { calendar: "/app/calendar", "find-time": "/app/find-time", spaces: "/app/spaces", budget: "/app/budget" } as const;
const LAUNCHED = "wcw-launched";

/**
 * Settings → Today and start screen → "Open the app on" (WCW-035). Only the first visit to /app in
 * a browsing session moves on; tapping Today afterwards stays on Today.
 */
export function StartScreen() {
  const pathname = usePathname();
  const router = useRouter();
  const onboarded = !!useAppState()?.profile.onboarded;
  useEffect(() => {
    if (!onboarded) return;
    let first = false;
    try {
      first = !sessionStorage.getItem(LAUNCHED);
      sessionStorage.setItem(LAUNCHED, "1");
    } catch { /* blocked storage: never redirect */ }
    const prefs = getPrefs(), start = prefs.startScreen;
    if (!first || pathname !== "/app" || start === "today") return;
    if (start === "budget" && !isOn(prefs, "expenses")) return; // Costs was switched off since
    router.replace(TARGET[start]);
    // Runs once per mount of the planner shell.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarded]);
  return null;
}
