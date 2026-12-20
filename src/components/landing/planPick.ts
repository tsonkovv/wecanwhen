"use client";
import { useCallback, useRef } from "react";
import { countStep } from "@/lib/togetherCount";
import { PLAN_COUNT_ON } from "@/lib/domain/planCount";
import { planStep, type PlanIntent } from "@/lib/domain/planIntent";
import { rememberIntent } from "@/lib/planIntent";

/**
 * Pricing taps and views (WCW-184). A tap keeps the plan for this tab
 * (lib/planIntent.ts) so sign-up and the Pro page show the same plan; the
 * aggregate counter gets only the step name, and only once PLAN_COUNT_ON.
 */
export function notePlanPick(plan: PlanIntent): void {
  rememberIntent(plan);
  if (PLAN_COUNT_ON) countStep(planStep(plan));
}

/** Counts "pricing_view" once per page load, when half the pricing section is on screen. */
export function usePricingSeen() {
  const done = useRef(false);
  return useCallback((el: HTMLElement | null) => {
    if (!el || done.current || !PLAN_COUNT_ON || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        done.current = true;
        countStep("pricing_view");
        io.disconnect();
      }
    }, { threshold: 0.3 });
    io.observe(el);
  }, []);
}
