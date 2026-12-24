"use client";
/** Keeps your logging streak (WCW-222): notes the days you log something, and finds the ones the planner can tell. */
import { useEffect } from "react";
import { findLogDays, wireLog } from "@/lib/logWatch";
import { useAppState } from "@/lib/store";

export function LogWatch() {
  const s = useAppState();
  useEffect(() => { wireLog(); }, []);
  // Whenever one of the lists that carry your name changes, also from the cloud.
  useEffect(() => { if (s) findLogDays(s); }, [s, s?.tasks, s?.shopping, s?.activity, s?.cloud?.userId]);
  return null;
}
