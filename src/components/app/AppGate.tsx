"use client";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAccount } from "@/lib/cloud/auth";
import { takeReturnToPro } from "@/lib/planIntent";
import { proHref } from "@/lib/domain/planIntent";
import { getState, useAppState } from "@/lib/store";
import { clearSetupPending, inSetup, setupPending } from "./setupFlag";
import { growFromSetup } from "./setupGrow";
import { tr, useI18n, useLangReady } from "@/lib/i18n";
import { fullTitle, routeTitle } from "@/lib/routeTitle";
import { useDocTitle } from "@/lib/useDocTitle";
import { holdConsent } from "@/lib/posthog";

type OnboardingType = typeof import("./Onboarding").Onboarding;

// Shaped like a screen (title, a line of text, cards) so the wait reads as "content is coming".
function Skeleton() {
  const { tr } = useI18n();
  return (
    <div className="skeleton-screen" aria-busy="true" aria-label={tr("Loading…")}>
      <span className="skeleton skeleton-title" />
      <span className="skeleton skeleton-line" />
      <span className="skeleton skeleton-card" />
      <span className="skeleton skeleton-card" />
    </div>
  );
}
const skeleton = <Skeleton />;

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

function OnboardingGate({ setupOnly, onDone }: { setupOnly?: boolean; onDone?: () => void }) {
  const [Comp, setComp] = useState<OnboardingType | null>(() => loaded);
  // No analytics question over sign-up and setup: on a phone it covered the email field (WCW-239). Today asks.
  useEffect(() => holdConsent(), []);
  useEffect(() => {
    if (Comp) return;
    let live = true;
    const attempt = () => loadOnboarding().then((c) => { if (live) setComp(() => c); }, () => { if (live) setTimeout(attempt, 2000); });
    attempt();
    return () => { live = false; };
  }, [Comp]);
  // Setup's long steps leave the page scrolled; whatever comes next (Today) starts at
  // the top, before it paints, so its first card is the first thing seen.
  useLayoutEffect(() => () => window.scrollTo(0, 0), []);
  return Comp ? <Comp setupOnly={setupOnly} onDone={onDone} /> : skeleton;
}

export function AppGate({ children }: { children: ReactNode }) {
  const s = useAppState();
  const path = usePathname();
  const [, rerender] = useState(0);
  const joining = !!path?.startsWith("/app/join");
  // Sign-up (WCW-043): a new account has only its personal space, so the
  // first shared space comes next. An account that already has one skips it.
  const pending = !!s?.profile.onboarded && !!s.cloud && setupPending();
  const needsSpace = pending && !s!.spaces.some((x) => x.kind !== "personal");
  useEffect(() => {
    if (pending && !needsSpace) clearSetupPending();
  }, [pending, needsSpace]);
  // A chosen language's words arrive with the app's first second; wait rather than flash English.
  const langReady = useLangReady();
  // The first real screen is about to paint: lift the launch curtain (WCW-108, LaunchCurtain).
  const ready = !!s && langReady;
  useLayoutEffect(() => { if (ready) document.documentElement.setAttribute("data-app-ready", ""); }, [ready]);
  // A tab title per screen, in the app language; sign-up and setup are not "Today" (funnel brief P2).
  const setup = !!s && !joining && inSetup(s);
  useDocTitle(ready ? fullTitle(tr(routeTitle(path, setup))) : null);
  if (!s || !langReady) return skeleton;
  // Invite links work on a fresh phone: joining replaces onboarding.
  if (!s.profile.onboarded && !joining) return <OnboardingGate />;
  if (needsSpace && !joining) return <OnboardingGate key="space" setupOnly onDone={() => { clearSetupPending(); rerender((n) => n + 1); }} />;
  return <><GrowIn /><IntentReturn />{children}</>;
}

/** Signed in after "Sign in to get Pro": back to the Pro page with the plan they picked (WCW-184). */
function IntentReturn() {
  const { session } = useAccount();
  const router = useRouter();
  useEffect(() => {
    if (!session) return;
    const plan = takeReturnToPro();
    if (plan) router.replace(proHref(plan));
  }, [session, router]);
  return null;
}

/** The first app screen after setup opens out of the setup card (setupGrow.ts); does nothing otherwise. */
function GrowIn() {
  useLayoutEffect(() => { growFromSetup(document.getElementById("main")); }, []);
  return null;
}
