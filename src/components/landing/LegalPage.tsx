import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { SiteFooter } from "./SiteFooter";
import "@/app/landing.css";

/** Simple text page (privacy policy, terms) in the landing page's look. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="lp">
      <header className="lp-top">
        <Link href="/" className="lp-logo" aria-label={`${BRAND.name} home`}>
          <img src="/brand/mark.svg" alt="" width={44} height={37} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <Link href="/app" className="lp-btn lp-btn-sm">Open app</Link>
      </header>
      <main className="lp-legal">
        <h1>{title}</h1>
        <p className="lp-muted">Last updated {updated}</p>
        <p className="lp-legal-draft" role="note">
          Draft for review. This text has not been checked by a lawyer yet and may change before launch.
        </p>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
