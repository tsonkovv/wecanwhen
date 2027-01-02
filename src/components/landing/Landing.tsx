import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { Go } from "@/components/landing/Go";
import { AccountLine, OpenAppLink } from "@/components/landing/OpenAppLink";
import { EveningCard, ListCard, PollCard } from "@/components/landing/AppCards";
import { PlayOnce } from "@/components/landing/PlayOnce";
import { ExampleWeek, PrivacyControl, StoryFlow, SundayMinute } from "@/components/landing/StoryFlow";
import { DemoArmBoot, DemoArmCount, LandingDemo } from "@/components/landing/LandingDemo";
import { PageTools } from "@/components/landing/PageTools";
import { PricingPlans } from "@/components/landing/PricingPlans";
import { StandaloneRedirect } from "@/components/landing/StandaloneRedirect";
import { SiteLangBoot } from "@/components/landing/SiteLangBoot";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteLangProvider } from "@/components/landing/SiteLang";
import { siteDict, siteT, SITE_LANG_INFO, type SiteLang } from "@/lib/site";
import { LADDER_PRICES, primaryCurrency } from "@/lib/domain/priceLadder";

/** Saturday or Sunday evening, or Sunday lunch: the poll on the wide first screen. */
function weekend(lang: SiteLang) {
  const day = new Intl.DateTimeFormat(SITE_LANG_INFO[lang].tag, { weekday: "short", timeZone: "UTC" });
  const [sat, sun] = [19, 20].map((d) => day.format(new Date(Date.UTC(2026, 11, d))));
  return [{ when: `${sat} 19:00`, n: 4 }, { when: `${sun} 19:00`, n: 2 }, { when: `${sun} 13:00`, n: 1 }];
}

/**
 * The landing page in one language (English at /, the others at /cs, /pl, /uk,
 * /bg). Every visible string goes through `t`, English text as the key
 * (src/lib/site/messages/*.json). It wears the app's look (WCW-D135, Plamen 2026-12-23:
 * "C style I like as shown"): the app's sky, its glass, and on the first screen the app's own
 * card with the next evening you share. Sections and their order are Website v2 (WCW-D98):
 * first screen, one week, shift couples, the Sunday minute, privacy, prices, questions.
 * One main button (WCW-D109): make a free-time link. The founding lifetime offer is with the
 * prices, no longer a bar over the logo.
 */
export function Landing({ lang }: { lang: SiteLang }) {
  const t = siteT(lang);
  const home = SITE_LANG_INFO[lang].path;
  const cur = primaryCurrency(lang);

  /** Search engines: what the product is and that it's free (schema.org WebApplication). */
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: BRAND.name,
    url: new URL(home, process.env.NEXT_PUBLIC_SITE_URL ?? "https://wecanwhen.app").href,
    inLanguage: SITE_LANG_INFO[lang].tag,
    description: t("A shared-life planner for couples, households, friends, families and trips: shared calendar, find a time everyone is free, polls, lists and cost splitting."),
    applicationCategory: "LifestyleApplication",
    operatingSystem: "Any (web app, installs to the home screen)",
    // The real offer (site brief 2026-12-19: not just "0 EUR" while Pro is sold): Free, and Pro
    // per shared space, in the currency this language's page leads with (WCW-D97).
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: cur },
      { "@type": "Offer", name: "Pro monthly, per shared space", price: LADDER_PRICES[cur].monthly.toFixed(2), priceCurrency: cur },
      { "@type": "Offer", name: "Pro yearly, per shared space", price: LADDER_PRICES[cur].annual.toFixed(2), priceCurrency: cur },
    ],
  };

  const faqs = [
    { q: t("Is it really free?"), a: t("Yes. Shared spaces, Find time, painting your shifts, polls, shopping, to-dos and cost splitting are free. Pro adds more room and extras for one shared space, priced per space, never per person. Any shared space can try Pro free for 7 days, with no card and nothing to cancel.") },
    { q: t("Do I need to download it from an app store?"), a: t("No. WeCanWhen runs in your browser. On iPhone, open it in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the ⋮ menu, then Install app. It opens full screen, like any other app, even offline.") },
    { q: t("How do my friends join?"), a: t("Send them a Free Together link: they answer in their browser, with no app and no account. To share a whole space and keep it in sync, sign in with your email and a one-time code (no password) and send an invite link from the space. Each invite works once and expires after 7 days.") },
    { q: t("Where is my data stored?"), a: t("With a free account, your spaces are stored in the EU (Frankfurt) and only the members of each space can see them. You can also use WeCanWhen on one device without an account: then nothing is uploaded. You can export a backup any time. Our privacy policy has the details.") },
    { q: t("What do other people see about my schedule?"), a: t("Only “free” or “busy” for the times you choose to share. Never what you’re doing. And if you haven’t shared a time, it shows as unknown. It is never treated as free.") },
    { q: t("What if my partner hasn’t answered the link yet?"), a: t("Nothing is lost. The link keeps working, so send it again any time. When they answer, they send it back to you with your overlap in it. Until they tap their times, nothing of theirs counts as free.") },
    { q: t("What happens to our group if I cancel Pro?"), a: t("Pro stays on until the end of the period you paid for. Then the space goes back to Free: nobody is removed and nothing is deleted. You just can’t add new people while the space has more than Free allows.") },
  ];

  return (
    <SiteLangProvider lang={lang} dict={siteDict(lang)}>
    <div className="lp site">
      <StandaloneRedirect />
      <SiteLangBoot lang={lang} />
      <DemoArmBoot />
      <DemoArmCount />
      <PageTools />
      <PlayOnce of=".lp-story li, .lp-ex-pair" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <header className="lp-top">
        <Link href={home} className="lp-logo" aria-label={t("{name} home", { name: BRAND.name })}>
          <img src="/brand/mark.svg" alt="" width={36} height={30} />
          <span className="lp-logo-word">{BRAND.wordmark}</span>
        </Link>
        {/* Wide screens only. On a phone the page is short and has one button (WCW-D135). */}
        <nav className="lp-top-nav" aria-label={t("Page")}>
          <Link href="/t">Free Together</Link>
          <a href="#inside">{t("How it works")}</a>
          <a href="#privacy">{t("Privacy")}</a>
          <a href="#pricing">{t("Pricing")}</a>
          <a href="#faq">{t("FAQ")}</a>
        </nav>
        {/* Top bar = people who already have it (Sign in / Open app); the first screen = new visitors. */}
        <OpenAppLink className="lp-top-cta" short />
      </header>

      <main>
        <section id="features" className="lp-hero">
          <div className="lp-hero-copy">
            <h1>{t("Different shifts. Same life.")}</h1>
            <p className="lp-hero-lead">{t("WeCanWhen finds when you and your partner are both free, night shifts included. Send one link, no app, no account.")}</p>
            <Link href="/t" className="lp-btn lp-btn-lg lp-btn-main lp-hero-go"><Go>{t("Make my free-time link")}</Go></Link>
            <p className="lp-hero-trust">{t("Only free or busy is shared. Stored in the EU. No ads.")}</p>
          </div>
          <div className="lp-hero-app">
            <EveningCard lang={lang} />
            {/* Room for two more on a wide screen: there is more in it than finding time. */}
            <div className="lp-hero-more">
              <ListCard title={t("Groceries")} items={[{ name: t("Bread"), done: true }, { name: t("Tomatoes") }, { name: t("Coffee beans") }]} />
              <PollCard title={t("Weekend dinner?")} most={5} votes={weekend(lang)} />
            </div>
          </div>
        </section>

        {/* Homepage demo (Muse P0-3, WCW-195): only in the demo arm of the A/B (landing.css hides it in control). */}
        <LandingDemo />

        <StoryFlow lang={lang} />

        <ExampleWeek lang={lang} />

        <div className="lp-two">
          <SundayMinute lang={lang} />
          <PrivacyControl lang={lang} />
        </div>

        <section id="pricing" className="lp-section">
          <h2>{t("Free for the things that matter")}</h2>
          <PricingPlans />
        </section>

        <section id="faq" className="lp-section lp-faq">
          <h2>{t("Questions")}</h2>
          <div className="lp-card lp-faq-list">
            {faqs.map((f) => (
              <details key={f.q} name="faq">
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-final">
          <h2>{t("Who are you making time for this week?")}</h2>
          <Link href="/t" className="lp-btn lp-btn-lg lp-btn-main"><Go>{t("Make my free-time link")}</Go></Link>
          <AccountLine />
        </section>
      </main>

      <SiteFooter lang={lang} />
    </div>
    </SiteLangProvider>
  );
}
