import Link from "next/link";
import { infoMetadata, InfoSheet } from "@/components/landing/AboutPage";
import { PROFILES } from "@/lib/agents/facts";
import { BRAND } from "@/lib/brand";
import { siteT, type SiteLang, type SiteT } from "@/lib/site";

const contact = (t: SiteT) => t("Questions, problems, feedback, refunds and privacy requests: one email address, {mail}.", { mail: BRAND.contactEmail });
export function contactMetadata(lang: SiteLang) {
  const t = siteT(lang);
  return infoMetadata(lang, "contact", t("Contact"), contact(t));
}

/** One email for everything, and what to write in it (WCW-264). No form, no phone, no promised reply time. */
export function ContactPage({ lang }: { lang: SiteLang }) {
  const t = siteT(lang);
  // Privacy and terms are in English only (WCW-D88): the link says so before you tap it.
  const english = lang === "en" ? "" : ` (${t("in English")})`;
  return (
    <InfoSheet lang={lang} page="contact" title={t("Contact")} description={contact(t)} intro={<>
      <p className="lp-lead">{t("One address for everything: questions, problems, feedback, billing, refunds and privacy requests.")}</p>
      <div className="lp-cta-row">
        <a href={`mailto:${BRAND.contactEmail}`} className="lp-btn">{t("Write to {mail}", { mail: BRAND.contactEmail })}</a>
      </div>
    </>}>
      <section>
        <h2>{t("If something doesn’t work")}</h2>
        <p>{t("Tell us which phone or browser you use and what you tapped before it went wrong.")}</p>
        <p>{t("The app can copy an error report for you: in Settings, at the very bottom, open Troubleshooting, then tap Copy diagnostics, and paste it into your email. Nothing is sent until you send it yourself.")}</p>
      </section>
      <section>
        <h2>{t("Billing and refunds")}</h2>
        <p>{t("For a refund, send us the email of your account and the date of the payment.")} <Link href="/terms#refunds" hrefLang="en">{t("Refund and withdrawal terms")}</Link>{english}</p>
      </section>
      <section>
        <h2>{t("Your data")}</h2>
        <p>{t("You can export or delete all of it yourself, in Settings.")} {t("For any other privacy request, write to the same address.")}</p>
      </section>
      <section>
        <h2>{t("Where else to look")}</h2>
        <ul className="lp-links">
          <li><Link prefetch={false} href="/app/help">{t("Help in the app")}</Link></li>
          <li><a href={PROFILES[0]} rel="noopener">{t("{name} on Instagram", { name: BRAND.name })}</a></li>
          <li><Link href="/privacy" hrefLang="en">{t("Privacy")}{english}</Link></li>
          <li><Link href="/terms" hrefLang="en">{t("Terms")}{english}</Link></li>
        </ul>
      </section>
    </InfoSheet>
  );
}
