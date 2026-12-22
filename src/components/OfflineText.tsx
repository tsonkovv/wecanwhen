"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

/** What someone without a connection sees, in the app's language (WCW-211). */
export function OfflineText() {
  const { tr } = useI18n();
  return (
    <div className="card stack">
      <h1>{tr("You’re offline")}</h1>
      <p>{tr("This page isn’t available offline. Your planner is: everything you’ve added is saved on this device.")}</p>
      <Link href="/app" className="btn">{tr("Open my planner")}</Link>
    </div>
  );
}
