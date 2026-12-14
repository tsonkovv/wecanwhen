"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/store";
import dynamic from "next/dynamic";

const skeleton = <div className="skeleton" aria-busy="true" aria-label="Loading" />;
// First run only: its forms, sign-in and dialogs stay out of every later app start.
const Onboarding = dynamic(() => import("./Onboarding").then((m) => m.Onboarding), { ssr: false, loading: () => skeleton });

export function AppGate({ children }: { children: ReactNode }) {
  const s = useAppState();
  const path = usePathname();
  if (!s) return skeleton;
  // Invite links work on a fresh phone: joining replaces onboarding.
  if (!s.profile.onboarded && !path?.startsWith("/app/join")) return <Onboarding />;
  return <>{children}</>;
}
