"use client";
import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { analyticsConsent, analyticsEnabled, consentHeld, setAnalyticsConsent, startAnalytics, subscribeConsent } from "@/lib/posthog";

const QUIET = ["/app/install", "/app/join"];

/**
 * The analytics question (WCW-193). Shown only when PostHog is switched on in this build and this
 * browser has not chosen yet. "Yes" and "No" are the same size and the card never comes back once
 * answered; the choice can be changed on the privacy page. Renders nothing when analytics is off.
 * Waits on the install page, where it covered the iPhone steps (WCW-209), and where somebody joins by an
 * invite, where it covered "Email me a code" (WCW-239): the next page asks.
 */
export function AnalyticsConsent() {
  const { tr } = useI18n();
  const choice = useSyncExternalStore(subscribeConsent, () => (analyticsEnabled() ? analyticsConsent() : "off"), () => "off");
  const held = useSyncExternalStore(subscribeConsent, consentHeld, () => true);
  useEffect(() => startAnalytics(), []);
  const quiet = QUIET.includes(usePathname() ?? "");
  if (choice !== null || held || quiet) return null;
  return (
    <section className="consent-card" role="region" aria-labelledby="consent-h" data-testid="analytics-consent">
      <h2 id="consent-h">{tr("Help us make WeCanWhen better?")}</h2>
      <p>
        {tr("With your OK we send PostHog (EU) seven anonymous steps, like “link made” or “plan added”. Never your name, email, plans or shifts. No ads.")}{" "}
        <Link href="/privacy#analytics">{tr("How we handle data")}</Link>
      </p>
      <div className="consent-actions">
        <button type="button" className="btn small secondary" onClick={() => setAnalyticsConsent("no")}>{tr("No thanks")}</button>
        <button type="button" className="btn small" onClick={() => setAnalyticsConsent("yes")}>{tr("Yes, that’s fine")}</button>
      </div>
    </section>
  );
}

/** On the privacy page: see and change the choice (legal pages are English only). */
export function AnalyticsChoice() {
  const choice = useSyncExternalStore(subscribeConsent, () => (analyticsEnabled() ? analyticsConsent() : "off"), () => "off");
  if (choice === "off") return null;
  return (
    <p data-testid="analytics-choice">
      Your choice on this device: <strong>{choice === "yes" ? "yes, anonymous analytics on" : choice === "no" ? "no analytics" : "not chosen yet"}</strong>.{" "}
      {choice !== "yes" && <button type="button" className="btn small secondary" onClick={() => setAnalyticsConsent("yes")}>Turn analytics on</button>}
      {choice !== "no" && <button type="button" className="btn small secondary" onClick={() => setAnalyticsConsent("no")}>Turn analytics off</button>}
    </p>
  );
}
