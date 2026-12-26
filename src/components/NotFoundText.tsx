"use client";
import { useEffect } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

/** Words of the 404 page in the visitor's language (WCW-211). LegalPage around it is marked English. */
export function NotFoundText({ part }: { part: "title" | "body" }) {
  const { lang, tr } = useI18n();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  if (part === "title") return <span lang={lang}>{tr("This page doesn’t exist")}</span>;
  return (
    <div lang={lang}>
      <p>{tr("The link may be old or mistyped. Your plans are safe: nothing on your device was changed.")}</p>
      <p style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        <Link href="/" className="lp-btn">{tr("Go to the home page")}</Link>
        <Link prefetch={false} href="/app" className="lp-btn lp-btn-ghost">{tr("Open your planner")}</Link>
      </p>
    </div>
  );
}
