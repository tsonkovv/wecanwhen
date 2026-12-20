"use client";
import { icsFileName, planToIcs, type IcsPlan } from "./domain/ics";
import type { CalEvent } from "./store";
import { countImport } from "./importCount";

/**
 * Saves a plan as an .ics file that Apple, Google and Outlook calendars can open
 * (WCW-030). Made on this device; nothing is sent anywhere.
 */
export function downloadPlanIcs(e: CalEvent | IcsPlan) {
  const blob = new Blob([planToIcs(e)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = icsFileName(e.title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari may still be reading the blob right after click().
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  // WCW-198: one aggregate count, nothing about the plan.
  countImport({ event: "ics_exported" });
}
