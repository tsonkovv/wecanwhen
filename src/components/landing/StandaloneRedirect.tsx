"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Installed app (home-screen launch) always opens the planner, never the marketing page. */
export function StandaloneRedirect() {
  const router = useRouter();
  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) router.replace("/app");
  }, [router]);
  return null;
}
