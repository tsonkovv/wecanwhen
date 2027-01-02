"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { InEveryLang, OfflineWords } from "@/components/rootWords";
import { usePageLang } from "@/lib/i18n";

/**
 * What someone without a connection sees, in the reader's language (WCW-211); its words come with the page. The planner is offered
 * only once this device is known to hold it: a visit to the website alone caches just this page,
 * and a button to a planner that isn't there would lead back here (WCW-225).
 */
export function OfflineText({ words }: { words: InEveryLang<OfflineWords> }) {
  const lang = usePageLang("/offline");
  const w = words[lang];
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  // null until the lookup answers; data-planner says what it found (the e2e tests wait for it).
  const [planner, setPlanner] = useState<boolean | null>(null);
  useEffect(() => {
    if (!("caches" in window)) return;
    caches.match("/app").then((r) => setPlanner(!!r), () => setPlanner(false));
  }, []);
  return (
    <div className="card stack" data-planner={planner === null ? undefined : planner ? "yes" : "no"}>
      <h1>{w.title}</h1>
      <p>
        {w.text}
        {planner && ` ${w.planner}`}
      </p>
      {planner && <Link href="/app" className="btn">{w.open}</Link>}
    </div>
  );
}
