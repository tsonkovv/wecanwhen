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
export function OpenAppLink({ className, fresh, short = false }: { className?: string; fresh?: string; short?: boolean }) {
  const s = useAppState();
  const { t } = useSiteT();
  const returning = !!s?.profile.onboarded;
  // Top bar (Plamen 2026-12-17): new visitors already see "Create your free account" in the hero,
  // so the top bar is for people who have an account: Sign in, not a second Sign up.
  if (short && !returning && cloudEnabled && !fresh) {
    return <Link href="/app?mode=signin" className={`${className ?? ""} lp-btn-ghost`}>{t("Sign in")}</Link>;
  }
  const label = returning
    ? short ? t("Open app") : t("Open your planner")
    : fresh ?? (cloudEnabled ? (short ? t("Sign up") : t("Create your free account")) : short ? t("Open app") : t("Start planning — it’s free"));
  return (
    <Link href="/app" className={className} onClick={returning || !cloudEnabled ? undefined : () => noteSignupStep("signup_cta")}>
      {label}{!short && <> <Icon name="arrowRight" size={18} /></>}
    </Link>
  );
}

/**
 * Simplify ship-now item 1 (WCW-185): one main button on the page ("Make my free-time
 * link"); the account door is a small line under it, still in plain sight for people
 * who already have one. Returning visitors get "Open your planner" in the same place.
 */
export function AccountLine() {
  const s = useAppState();
  const { t } = useSiteT();
  const returning = !!s?.profile.onboarded;
  if (returning) return <p className="lp-account-line"><Link href="/app">{t("Open your planner")}</Link></p>;
  if (!cloudEnabled) return <p className="lp-account-line"><Link href="/app">{t("Start planning — it’s free")}</Link></p>;
  return (
    <p className="lp-account-line">
      {t("Already have an account?")} <Link href="/app?mode=signin">{t("Sign in")}</Link>
    </p>
  );
}
