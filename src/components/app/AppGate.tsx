"use client";
import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { getState, useAppState } from "@/lib/store";

type OnboardingType = typeof import("./Onboarding").Onboarding;

const skeleton = <div className="skeleton" aria-busy="true" aria-label="Loading" />;

// First run only: its forms, sign-in and dialogs stay out of every later app start.
// Not React.lazy: Suspense holds revealed content back ~300 ms, which a first
// visit would see. The module is swapped in as soon as it has loaded instead.
let loaded: OnboardingType | null = null;
let loading: Promise<OnboardingType> | null = null;
const loadOnboarding = () =>
  (loading ??= import("./Onboarding").then(
    (m) => (loaded = m.Onboarding),
    (e) => { loading = null; throw e; },
  ));
// A first visit fetches it while the app starts, not after; everyone else never does.
if (typeof window !== "undefined") {
  try {
    if (!getState().profile.onboarded) void loadOnboarding().catch(() => {});
  } catch {}
}

function OnboardingGate() {
  const [Comp, setComp] = useState<OnboardingType | null>(() => loaded);
  useEffect(() => {
    if (Comp) return;
    let live = true;
    const attempt = () => loadOnboarding().then((c) => { if (live) setComp(() => c); }, () => { if (live) setTimeout(attempt, 2000); });
    attempt();
    return () => { live = false; };
  }, [Comp]);
  return Comp ? <Comp /> : skeleton;
}

export function AppGate({ children }: { children: ReactNode }) {
  const s = useAppState();
  const path = usePathname();
  if (!s) return skeleton;
  // Invite links work on a fresh phone: joining replaces onboarding.
  if (!s.profile.onboarded && !path?.startsWith("/app/join")) return <OnboardingGate />;
  return <>{children}</>;
}
