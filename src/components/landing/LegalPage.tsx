import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { SiteFooter } from "./SiteFooter";
import { EnglishOnlyNote } from "./EnglishOnlyNote";
import "@/app/landing.css";

/** Simple text page (privacy policy, terms, promise, short landing tests) in the landing page's look. */
export function LegalPage({
  title,
  updated,
  draft = false,
  englishOnly = false,
  children,
}: {
  title: ReactNode;
  updated?: string;
  /** Shows the "not checked by a lawyer yet" note. Off for plain marketing pages. */
  draft?: boolean;
  /** Terms and privacy: a one-line "only in English" note in the visitor's language (WCW-190). */
  englishOnly?: boolean;
  children: ReactNode;
}) {
  // These pages are English only (WCW-D83/D88), so the content says so to screen readers and
  // translators even when the app language has set <html lang> to cs/pl/uk/bg (fix batch 2026-12-20).
  return (
    <div className="lp" lang="en">
      <header className="lp-top">
        <Link href="/" className="lp-logo" aria-label={`${BRAND.name} home`}>
          <img src="/brand/mark.svg" alt="" width={44} height={37} />
          <span>{BRAND.wordmark}</span>
        </Link>
        <Link href="/app" className="lp-btn lp-btn-sm">Open app</Link>
      </header>
      <main className="lp-legal">
        <h1>{title}</h1>
        {englishOnly && <EnglishOnlyNote />}
        {updated && <p className="lp-muted">Last updated {updated}</p>}
        {draft && (
          <p className="lp-legal-draft" role="note">
            Draft for review. This text has not been checked by a lawyer yet and may change before launch.
          </p>
        )}
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
