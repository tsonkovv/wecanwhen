"use client";
import type { ReactNode } from "react";
import { useAppState } from "@/lib/store";
import { Onboarding } from "./Onboarding";

export function AppGate({ children }: { children: ReactNode }) {
  const s = useAppState();
  if (!s) return <div className="skeleton" aria-busy="true" aria-label="Loading" />;
  if (!s.profile.onboarded) return <Onboarding />;
  return <>{children}</>;
}
