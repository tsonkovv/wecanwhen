import Link from "next/link";
import { BRAND, feedbackHref } from "@/lib/brand";
import { GUIDE_WORDS } from "@/lib/guides/words";
import { INTENT_LINKS } from "@/lib/intentPages";
import { siteT, SITE_LANG_INFO, SITE_LANGS, type SiteLang } from "@/lib/site";
import { infoPath } from "@/lib/site/infoPages";

/**
 * Footer shared by the landing page and the legal pages. The search pages are
 * English, so their links stay English; the language row moves between the
 * landing's languages (English as /?lang=en, so the choice is remembered).
 */
export function SiteFooter({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const guides = lang === "cs" ? "cs" : "en"; // written in these two languages
  return (
    <footer className="lp-foot">
      <span className="lp-foot-brand"><img src="/brand/mark.svg" alt="" width={28} height={23} /> {BRAND.wordmark}</span>
      <nav className="lp-foot-links is-uses" aria-label={t("Use it for")}>
        {INTENT_LINKS.map((l) => <Link key={l.href} href={l.href} hrefLang="en" lang="en">{l.label}</Link>)}
        <Link href={GUIDE_WORDS[guides].path} hrefLang={guides} lang={guides}>{GUIDE_WORDS[guides].name}</Link>
      </nav>
      <nav className="lp-foot-links is-legal" aria-label={t("Footer")}>
        <Link href={infoPath(lang, "about")}>{t("About")}</Link>
        <Link href={infoPath(lang, "contact")}>{t("Contact")}</Link>
        <Link href="/privacy">{t("Privacy")}</Link>
        <Link href="/terms">{t("Terms")}</Link>
        <a href={feedbackHref}>{t("Send feedback")}</a>
      </nav>
      <nav className="lp-foot-links is-langs" aria-label={t("Language")}>
        {SITE_LANGS.map((l) => (
          <a key={l} href={l === "en" ? "/?lang=en" : SITE_LANG_INFO[l].path} hrefLang={SITE_LANG_INFO[l].tag} lang={l} aria-current={l === lang ? "page" : undefined}>{SITE_LANG_INFO[l].name}</a>
        ))}
      </nav>
      <span className="lp-muted">© {BRAND.name}</span>
    </footer>
  );
}
