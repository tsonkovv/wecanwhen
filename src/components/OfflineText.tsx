"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

/**
 * What someone without a connection sees, in the app's language (WCW-211). The planner is offered
 * only once this device is known to hold it: a visit to the website alone caches just this page,
 * and a button to a planner that isn't there would lead back here (WCW-225).
 */
export function OfflineText() {
  const { lang, tr } = useI18n();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // null until the lookup answers; data-planner says what it found (the e2e tests wait for it).
  const [planner, setPlanner] = useState<boolean | null>(null);
  useEffect(() => {
    if (!("caches" in window)) return;
    caches.match("/app").then((r) => setPlanner(!!r), () => setPlanner(false));
  }, []);
  return (
    <div className="card stack" data-planner={planner === null ? undefined : planner ? "yes" : "no"}>
      <h1>{tr("You’re offline")}</h1>
      <p>
        {tr("This page isn’t available offline.")}
        {planner && ` ${tr("Your planner is: everything you’ve added is saved on this device.")}`}
      </p>
      {planner && <Link href="/app" className="btn">{tr("Open my planner")}</Link>}
    </div>
  );
}
