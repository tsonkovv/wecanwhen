"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { cloudEnabled } from "@/lib/cloud/client";
import { useAppState } from "@/lib/store";
import { noteSignupStep } from "@/lib/signupCount";
import { useSiteT } from "./SiteLang";

/**
 * The landing's one primary action. New visitors: create a free account
 * (WCW-043; "Start planning" where accounts are off). Returning visitors:
 * open their planner. `short` is the top-bar size. Never shows personal
 * data: the landing is a public page.
 */
// WCW-222: links into the app from public pages never prefetch it (prefetch={false}, here and on every
// page a visitor can land on; /offline keeps it, as it only shows without a connection). The prefetch pulled
// about 470 KB of the app onto a phone right after the landing loaded; the page now fetches it on the tap,
// unless the service worker has cached it already (public/sw.js). e2e/ad-landing.cjs checks 13 public pages.
export function OpenAppLink({ className, fresh, short = false }: { className?: string; fresh?: string; short?: boolean }) {
  const s = useAppState();
  const { t } = useSiteT();
  const returning = !!s?.profile.onboarded;
  // Top bar (Plamen 2026-12-17): new visitors already see "Create your free account" in the hero,
  // so the top bar is for people who have an account: Sign in, not a second Sign up.
  if (short && !returning && cloudEnabled && !fresh) {
    return <Link prefetch={false} href="/app?mode=signin" className={className}>{t("Sign in")}</Link>;
  }
  const label = returning
    ? short ? t("Open app") : t("Open your planner")
    : fresh ?? (cloudEnabled ? (short ? t("Sign up") : t("Create your free account")) : short ? t("Open app") : t("Start planning — it’s free"));
  return (
    <Link prefetch={false} href="/app" className={className} onClick={returning || !cloudEnabled ? undefined : () => noteSignupStep("signup_cta")}>
      {label}{!short && <> <Icon name="arrowRight" size={18} /></>}
    </Link>
  );
}

/**
 * The account door as one small line under the last button (WCW-185), for people who already
 * have one and are now far from the top bar. Returning visitors get "Open your planner" there.
 * On the first screen the top bar's own Sign in is right above, so it isn't said twice (WCW-D135).
 */
export function AccountLine() {
  const s = useAppState();
  const { t } = useSiteT();
  const returning = !!s?.profile.onboarded;
  if (returning) return <p className="lp-account-line"><Link prefetch={false} href="/app">{t("Open your planner")}</Link></p>;
  if (!cloudEnabled) return <p className="lp-account-line"><Link prefetch={false} href="/app">{t("Start planning — it’s free")}</Link></p>;
  return (
    <p className="lp-account-line">
      {t("Already have an account?")} <Link prefetch={false} href="/app?mode=signin">{t("Sign in")}</Link>
    </p>
  );
}
