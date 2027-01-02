import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { siteT, SITE_LANG_INFO, type SiteLang } from "@/lib/site";
import { SiteFooter } from "./SiteFooter";
import { EnglishOnlyNote } from "./EnglishOnlyNote";
import { PageTools } from "./PageTools";
import "@/app/site.css";

/**
 * A page of text in the website's look (site.css): privacy, terms, promise, 404 and the pages
 * made for search. The words sit on one sheet of glass over the sky. `intro` stands above the
 * sheet, on the sky, like the landing's first screen: a lead, a button, a piece of the app.
 */
export function LegalPage({
  title,
  updated,
  draft = false,
  englishOnly = false,
  intro,
  lang = "en",
  children,
}: {
  title: ReactNode;
  updated?: string;
  /** Shows the "not checked by a lawyer yet" note. Off for plain marketing pages. */
  draft?: boolean;
  /** Terms and privacy: a one-line "only in English" note in the visitor's language (WCW-190). */
  englishOnly?: boolean;
  intro?: ReactNode;
  /** The guides are also in Czech (WCW-D147); everything else here is English. */
  lang?: SiteLang;
  children: ReactNode;
}) {
  // Most of these pages are English only (WCW-D83/D88), so the content says so to screen readers and
  // translators even when the app language has set <html lang> to cs/pl/uk/bg (fix batch 2026-12-20).
  const t = siteT(lang);
  return (
    <div className="lp site" lang={lang}>
      <header className="lp-top">
        <Link href={SITE_LANG_INFO[lang].path} className="lp-logo" aria-label={t("{name} home", { name: BRAND.name })}>
          <img src="/brand/mark.svg" alt="" width={36} height={30} />
          <span className="lp-logo-word">{BRAND.wordmark}</span>
        </Link>
        <Link prefetch={false} href="/app" className="lp-top-cta">{t("Open app")}</Link>
      </header>
      <main className="lp-legal">
        <div className="lp-intro">
          <h1>{title}</h1>
          {intro}
          {englishOnly && <EnglishOnlyNote />}
          {updated && <p className="lp-muted">Last updated {updated}</p>}
          {draft && (
            <p className="lp-legal-draft" role="note">
              Draft for review. This text has not been checked by a lawyer yet and may change before launch.
            </p>
          )}
        </div>
        <div className="lp-sheet">{children}</div>
      </main>
      <PageTools />
      <SiteFooter lang={lang} />
    </div>
  );
}
