"use client";
import { icsFileName, planToIcs, reminderToIcs, type IcsPlan } from "./domain/ics";
import { monthsOf, remindOf } from "./domain/remind";
import type { CalEvent, Task } from "./store";
import { countImport } from "./importCount";
import { tr } from "./i18n";

/** What to say once a file is saved: a download is easy to miss, and the copy doesn't follow the plan (WCW-252). */
export const savedCopy = () => tr("Calendar file saved. It’s a copy: save it again if anything changes.");

/**
 * Saves a plan as an .ics file that Apple, Google and Outlook calendars can open
 * (WCW-030). Made on this device; nothing is sent anywhere.
 */
export function downloadPlanIcs(e: CalEvent | IcsPlan) {
  save(planToIcs(e), e.title);
}

/** A long-term reminder (WCW-224) the same way: the phone's own calendar reminds, with no account and no alerts. */
export function downloadReminderIcs(t: Task) {
  const r = remindOf(t);
  if (!r || !t.due) return;
  save(reminderToIcs({ id: t.id, title: t.title, due: t.due, days: r.days, months: t.repeat?.fromDone ? 0 : monthsOf(t.repeat), start: t.repeat?.start }), t.title);
}

function save(ics: string, title: string) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = icsFileName(title);
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari may still be reading the blob right after click().
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  // WCW-198: one aggregate count, nothing about the plan.
  countImport({ event: "ics_exported" });
}
