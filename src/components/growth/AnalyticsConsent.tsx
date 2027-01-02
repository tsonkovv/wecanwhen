"use client";
import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ConsentWords, InEveryLang } from "@/components/rootWords";
import { usePageLang } from "@/lib/i18n";
import { analyticsConsent, analyticsEnabled, consentHeld, setAnalyticsConsent, startAnalytics, subscribeConsent } from "@/lib/posthog";

const QUIET = ["/app/install", "/app/join"];

/**
 * The analytics question (WCW-193). Shown only when PostHog is switched on in this build and this
 * browser has not chosen yet. "Yes" and "No" are the same size and the card never comes back once
 * answered; the choice can be changed on the privacy page. Renders nothing when analytics is off.
 * Waits on the install page, where it covered the iPhone steps (WCW-209), and where somebody joins by an
 * invite, where it covered "Email me a code" (WCW-239): the next page asks. Its words come with the page
 * (rootWords.ts).
 */
export function AnalyticsConsent({ words }: { words: InEveryLang<ConsentWords> }) {
  const path = usePathname() ?? "";
  const lang = usePageLang(path);
  const w = words[lang];
  const choice = useSyncExternalStore(subscribeConsent, () => (analyticsEnabled() ? analyticsConsent() : "off"), () => "off");
  const held = useSyncExternalStore(subscribeConsent, consentHeld, () => true);
  useEffect(() => startAnalytics(), []);
  const quiet = QUIET.some((q) => path === q || path.startsWith(`${q}/`)); // /app/join/cs too (WCW-257)
  if (choice !== null || held || quiet) return null;
  return (
    <section lang={lang} className="consent-card" role="region" aria-labelledby="consent-h" data-testid="analytics-consent">
      <h2 id="consent-h">{w.title}</h2>
      <p>
        {w.text} <Link href="/privacy#analytics">{w.more}</Link>
      </p>
      <div className="consent-actions">
        <button type="button" className="btn small secondary" onClick={() => setAnalyticsConsent("no")}>{w.no}</button>
        <button type="button" className="btn small" onClick={() => setAnalyticsConsent("yes")}>{w.yes}</button>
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
