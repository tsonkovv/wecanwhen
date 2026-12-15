"use client";
import { useEffect } from "react";
import { notePage } from "@/lib/channelCount";

/** Counts one view of a search intent page (WCW-080), only when the founder's switch is on. */
export function PageView({ step }: { step: Parameters<typeof notePage>[0] }) {
  useEffect(() => notePage(step), [step]);
  return null;
}
