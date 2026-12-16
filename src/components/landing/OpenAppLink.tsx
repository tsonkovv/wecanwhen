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
  const label = returning
    ? short ? t("Open app") : t("Open your planner")
    : fresh ?? (cloudEnabled ? (short ? t("Sign up") : t("Create your free account")) : short ? t("Open app") : t("Start planning — it’s free"));
  return (
    <Link href="/app" className={className} onClick={returning || !cloudEnabled ? undefined : () => noteSignupStep("signup_cta")}>
      {label}{!short && <> <Icon name="arrowRight" size={18} /></>}
    </Link>
  );
}

/** "Sign in" for people with an account on another device. Hidden for returning visitors and where accounts are off. */
export function SignInLink({ className, label }: { className?: string; label?: string }) {
  const s = useAppState();
  const { t } = useSiteT();
  if (!cloudEnabled || s?.profile.onboarded) return null;
  return <Link href="/app?mode=signin" className={className}>{label ?? t("Sign in")}</Link>;
}
