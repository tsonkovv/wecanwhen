"use client";
import { ViewTransition, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/**
 * Pose-to-pose page changes: the old screen fades out quickly, the new one rises in.
 * Keyed by route so React pairs old and new content; the nav and its travelling tab
 * pill stay outside, as the fixed reference point. Browsers without the View
 * Transitions API simply swap pages, as before.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} name="page" share="page" enter="page" exit="page" default="none">
      <div className="page-flow">{children}</div>
    </ViewTransition>
  );
}
