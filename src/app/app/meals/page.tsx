"use client";
import { Suspense } from "react";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { MealsScreen } from "@/components/app/meals/MealsScreen";

/** WeCanEat (WCW-212): dinners on evenings you share. Shown only in builds with NEXT_PUBLIC_WECANEAT=beta. */
export default function MealsPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <MealsScreen />
    </Suspense>
  );
}
