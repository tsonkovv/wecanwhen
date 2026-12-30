"use client";
/**
 * Keeps your streaks: notes the days you log something (WCW-223) and finds the ones the planner can tell, and notes when a
 * shared plan leaves its week, whoever moved it (WCW-260). Also moves what a group has agreed to when no phone has, and
 * takes back a yes that came after I had taken the question back.
 */
import { useEffect } from "react";
import { settleOffers } from "@/lib/askOffer";
import { hasOffers } from "@/lib/askSeen";
import { todayISO } from "@/lib/dates";
import { LOW_BATTERY } from "@/lib/domain/lowBatteryFlag";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { findLogDays, logOwner, wireLog } from "@/lib/logWatch";
import { takeLateYes } from "@/lib/lowBattery";
import { useBack } from "@/lib/lowDay";
import { notePlanDays } from "@/lib/planDays";
import { getState, useAppState } from "@/lib/store";

export function LogWatch() {
  const s = useAppState();
  useEffect(() => { wireLog(); }, []);
  // Whenever one of the lists that carry your name changes, also from the cloud.
  useEffect(() => { if (s) findLogDays(s); }, [s, s?.tasks, s?.shopping, s?.activity, s?.cloud?.userId]);
  useEffect(() => { if ((LOW_BATTERY || TOGETHER_SCORE) && s) notePlanDays(s, todayISO()); }, [s, s?.events, s?.spaces]);
  // I took a low-battery day back while a yes was on its way: when it comes, that plan goes back too.
  const back = useBack(logOwner(s));
  useEffect(() => { if (LOW_BATTERY && s && back) takeLateYes(back.plans, Date.now()); }, [s, s?.events, back]);
  // All of a group have said yes and nobody's phone has moved the plan. A moment later: the last one's phone may be about to.
  useEffect(() => {
    if (!s || !hasOffers()) return;
    const t = setTimeout(() => settleOffers(getState(), Date.now()), 2000);
    return () => clearTimeout(t);
  }, [s, s?.asks, s?.events, s?.spaces]);
  return null;
}
