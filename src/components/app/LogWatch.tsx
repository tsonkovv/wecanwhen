"use client";
/**
 * Keeps your streaks: notes the days you log something (WCW-223) and finds the ones the planner can tell, and notes when a
 * shared plan leaves its week, whoever moved it (WCW-260).
 */
import { useEffect } from "react";
import { isUpToDate, useSyncStatus } from "@/lib/cloud/sync";
import { todayISO } from "@/lib/dates";
import { LOW_BATTERY } from "@/lib/domain/lowBatteryFlag";
import { findLogDays, logOwner, wireLog } from "@/lib/logWatch";
import { putPlansBack } from "@/lib/lowBattery";
import { forgetBack, useBack } from "@/lib/lowDay";
import { notePlanDays } from "@/lib/planDays";
import { useAppState } from "@/lib/store";

export function LogWatch() {
  const s = useAppState();
  useEffect(() => { wireLog(); }, []);
  // Whenever one of the lists that carry your name changes, also from the cloud.
  useEffect(() => { if (s) findLogDays(s); }, [s, s?.tasks, s?.shopping, s?.activity, s?.cloud?.userId]);
  useEffect(() => { if (LOW_BATTERY && s) notePlanDays(s, todayISO()); }, [s, s?.events, s?.spaces]);
  // I took a low-battery day back while a yes was on its way: once the account has answered, those plans go back too.
  const sync = useSyncStatus(), back = useBack(logOwner(s)), isIn = !!back && isUpToDate(sync) && !sync.pending && (sync.lastSync ?? 0) > back.at;
  useEffect(() => { if (isIn && back) { putPlansBack(back.plans, Date.now()); forgetBack(); } }, [isIn, back]);
  return null;
}
