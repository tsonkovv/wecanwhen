"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

/**
 * What someone without a connection sees, in the app's language (WCW-211). The planner is offered
 * only when this device holds it: a visit to the website alone caches just this page (WCW-225).
 */
export function OfflineText() {
  const { tr } = useI18n();
  const [planner, setPlanner] = useState(true);
  useEffect(() => {
    if (!("caches" in window)) return;
    caches.match("/app").then((r) => setPlanner(!!r), () => {});
  }, []);
  return (
    <div className="card stack">
      <h1>{tr("You’re offline")}</h1>
      <p>
        {tr("This page isn’t available offline.")}
        {planner && ` ${tr("Your planner is: everything you’ve added is saved on this device.")}`}
      </p>
      {planner && <Link href="/app" className="btn">{tr("Open my planner")}</Link>}
    </div>
  );
}
