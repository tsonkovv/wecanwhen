"use client";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { useAppState } from "@/lib/store";

/** "Start planning" for new visitors, "Open your planner" for returning ones. Never shows personal data: the landing is a public page. */
export function OpenAppLink({ className, fresh = "Start planning — it’s free" }: { className?: string; fresh?: string }) {
  const s = useAppState();
  const returning = !!s?.profile.onboarded;
  return (
    <Link href="/app" className={className}>
      {returning ? "Open your planner" : fresh} <Icon name="arrowRight" size={18} />
    </Link>
  );
}
