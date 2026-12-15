"use client";
import { useEffect } from "react";
import { countStep } from "@/lib/togetherCount";
import type { TogetherStep } from "@/lib/domain/togetherSteps";

/** Adds 1 to an aggregate counter step when the page is opened (no IDs, no cookies). */
export function CountView({ step }: { step: TogetherStep }) {
  useEffect(() => countStep(step), [step]);
  return null;
}
