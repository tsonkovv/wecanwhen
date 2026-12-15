"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { cloudEnabled } from "@/lib/cloud/client";
import { useAppState } from "@/lib/store";
import { noteSignupStep } from "@/lib/signupCount";

/**
 * The landing's one primary action. New visitors: create a free account
 * (WCW-043; "Start planning" where accounts are off). Returning visitors:
 * open their planner. `short` is the top-bar size. Never shows personal
 * data: the landing is a public page.
 */
export function OpenAppLink({ className, fresh, short = false }: { className?: string; fresh?: string; short?: boolean }) {
  const s = useAppState();
  const returning = !!s?.profile.onboarded;
  const label = returning
    ? short ? "Open app" : "Open your planner"
    : fresh ?? (cloudEnabled ? (short ? "Sign up" : "Create your free account") : short ? "Open app" : "Start planning — it’s free");
  return (
    <Link href="/app" className={className} onClick={returning || !cloudEnabled ? undefined : () => noteSignupStep("signup_cta")}>
      {label}{!short && <> <Icon name="arrowRight" size={18} /></>}
    </Link>
  );
}

/** "Sign in" for people with an account on another device. Hidden for returning visitors and where accounts are off. */
export function SignInLink({ className, label = "Sign in" }: { className?: string; label?: string }) {
  const s = useAppState();
  if (!cloudEnabled || s?.profile.onboarded) return null;
  return <Link href="/app?mode=signin" className={className}>{label}</Link>;
}
