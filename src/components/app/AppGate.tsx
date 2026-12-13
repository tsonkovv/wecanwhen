"use client";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAppState } from "@/lib/store";
import { Onboarding } from "./Onboarding";

export function AppGate({ children }: { children: ReactNode }) {
  const s = useAppState();
  const path = usePathname();
  if (!s) return <div className="skeleton" aria-busy="true" aria-label="Loading" />;
  // Invite links work on a fresh phone: joining replaces onboarding.
  if (!s.profile.onboarded && !path?.startsWith("/app/join")) return <Onboarding />;
  return <>{children}</>;
}
