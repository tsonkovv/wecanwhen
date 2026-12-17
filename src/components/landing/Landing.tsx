import type { CSSProperties } from "react";
import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { Icon } from "@/components/Icon";
import { OpenAppLink } from "@/components/landing/OpenAppLink";
import { InstallNudge } from "@/components/landing/InstallNudge";
import { AppScreen } from "@/components/landing/AppScreen";
import { TogetherHook } from "@/components/landing/TogetherHook";
import { FeatureShowcase } from "@/components/landing/FeatureShowcase";
import { PricingPlans } from "@/components/landing/PricingPlans";
import { LifetimeBar } from "@/components/landing/LifetimeBar";
import { StandaloneRedirect } from "@/components/landing/StandaloneRedirect";
import { SiteLangBoot } from "@/components/landing/SiteLangBoot";
import { MobileMenu } from "@/components/landing/MobileMenu";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteLangProvider } from "@/components/landing/SiteLang";
import { PlanLoop } from "@/components/motion/PlanLoop";
import { HookPlay } from "@/components/landing/HookPlay";
import { InstallShow } from "@/components/landing/InstallShow";
import { siteDict, siteT, SITE_LANG_INFO, type SiteLang } from "@/lib/site";

/**
 * The landing page in one language (English at /, the others at /cs, /pl, /uk,
 * /bg). Every visible string goes through `t`, English text as the key
 * (src/lib/site/messages/*.json). Shorter since the 2026-12-16 review: hook,
 * how it works, Free Together, features, privacy, price, questions.
 */
/** When each chat message starts arriving, in ms (the chat plays in motion.css). */
const CHAT_AT = [0, 1000, 2000, 2900, 3500];

export function Landing({ lang }: { lang: SiteLang }) {
  const t = siteT(lang);
  const home = SITE_LANG_INFO[lang].path;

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
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  };

  const chat: { who: string; text: string; me?: boolean }[] = [
    { who: "Mia", text: t("We need to catch up!! When are you all free?") },
    { who: "Alex", text: t("Next week maybe? I’m on nights till Thursday") },
    { who: "Sam", text: t("Weekend works. Wait, not Saturday") },
    { who: t("You"), text: t("Sunday?"), me: true },
    { who: "Mia", text: t("Ahh Sunday’s my mum’s. Let’s just do sometime soon 😅") },
  ];

  const faqs = [
    { q: t("Is it really free?"), a: t("Yes. Shared spaces, Find time, painting your shifts, polls, shopping, to-dos and cost splitting are free. Pro adds more room and extras for one shared space, priced per space, never per person. Any shared space can try Pro free for 7 days, with no card and nothing to cancel.") },
    { q: t("Do I need to download it from an app store?"), a: t("No. WeCanWhen runs in your browser. On iPhone, open it in Safari, tap Share, then Add to Home Screen. On Android, open it in Chrome, tap the ⋮ menu, then Install app. It opens full screen, like any other app, even offline.") },
    { q: t("How do my friends join?"), a: t("Send them a Free Together link: they answer in their browser, with no app and no account. To share a whole space and keep it in sync, sign in with your email and a one-time code (no password) and send an invite link from the space. Each invite works once and expires after 7 days.") },
    { q: t("Where is my data stored?"), a: t("With a free account, your spaces are stored in the EU (Frankfurt) and only the members of each space can see them. You can also use WeCanWhen on one device without an account: then nothing is uploaded. You can export a backup any time. Our privacy policy has the details.") },
    { q: t("What do other people see about my schedule?"), a: t("Only “free” or “busy” for the times you choose to share. Never what you’re doing. And if you haven’t shared a time, it shows as unknown. It is never treated as free.") },
    { q: t("Who is it for?"), a: t("Couples with mismatched shifts, busy households, families, and friend groups tired of “we should catch up sometime”.") },
  ];

  return (
    <SiteLangProvider lang={lang} dict={siteDict(lang)}>
    <div className="lp">
      <StandaloneRedirect />
      <SiteLangBoot lang={lang} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <LifetimeBar />
      <header className="lp-top">
        <Link href={home} className="lp-logo" aria-label={t("{name} home", { name: BRAND.name })}>
          <img src="/brand/mark.svg" alt="" width={44} height={37} />
          <span className="lp-logo-word">{BRAND.wordmark}</span>
        </Link>
        <nav className="lp-top-nav" aria-label={t("Page")}>
          <Link href="/t" className="lp-top-ft">Free Together</Link>
          <a href="#features">{t("Features")}</a>
          <a href="#how">{t("How it works")}</a>
          <a href="#pricing">{t("Pricing")}</a>
          <a href="#faq">{t("FAQ")}</a>
        </nav>
        {/* Top bar = people who already have it (Sign in / Open app); the hero = new visitors. One door each, never two sign-ups. */}
        <OpenAppLink className="lp-btn lp-btn-sm lp-top-cta" short />
        <MobileMenu />
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <h1>
              {t("Find time. Make plans.")} <span className="lp-hl">{t("Do life together.")}</span>
            </h1>
            <p className="lp-lead">
              {t("See when everyone’s free, night shifts included, and turn it into a plan in three taps.")}
            </p>
            <div className="lp-cta-row">
              <OpenAppLink className="lp-btn lp-btn-lg" />
              <InstallNudge />
            </div>
            <p className="lp-or" aria-hidden><span>{t("or")}</span></p>
            {/* Second door (WCW-143, Plamen's pick): Free Together works with no account, so it gets its own way in from the first screen. */}
            <Link href="/t" className="lp-door">
              <span className="lp-door-week" aria-hidden><i /><i className="on" /><i className="on" /><i /></span>
              <span className="lp-door-text"><b>{t("Find when you’re both free")}</b><small>{t("One link, no sign-up")}</small></span>
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          <div className="lp-hero-art">
            <div className="lp-hero-glow" />
            <AppScreen name="find-time" alt={t("WeCanWhen Find time: a week grid for you and Jamie with the days you are both free ticked")} className="lp-screen-hero" eager />
            <div className="lp-float lp-float-1"><span className="lp-float-icon soft-lime"><Icon name="check" size={14} /></span><span><b>{t("Sat 19:00")}</b> {t("confirmed")}</span></div>
            <div className="lp-float lp-float-2"><span className="lp-float-icon soft-lilac"><Icon name="clock" size={14} /></span><span>{t("Alex is free from 14:00")}</span></div>
          </div>
        </section>

        <section id="problem" className="lp-section">
          <div className="lp-hook">
            <HookPlay />
            <div className="lp-hook-chat" aria-label={t("A typical group chat")}>
              <p className="lp-hook-top"><span className="lp-hook-avs" aria-hidden><i>M</i><i>A</i><i>S</i></span> {t("Weekend plans")} <small>{t("4 people")}</small></p>
              {chat.map((m, i) => (
                <p key={i} className={`lp-bubble ${m.me ? "is-me" : ""}`} style={{ "--d": `${CHAT_AT[i]}ms` } as CSSProperties}>
                  {!m.me && <i className="lp-typing" aria-hidden><i /><i /><i /></i>}
                  <span className="lp-bubble-body">{!m.me && <b>{m.who}</b>}{m.text}</span>
                </p>
              ))}
              <p className="lp-hook-count">{t("… 47 messages later, nothing is booked.")}</p>
            </div>
            <div className="lp-hook-copy">
              <h2>{t("“Sometime soon” is not a plan.")}</h2>
              <div className="lp-hook-reveal">
                <AppScreen name="together-result" alt={t("WeCanWhen: 2 evenings together this week. Best bet: Thursday evening.")} className="lp-screen-reveal" />
              </div>
              <p className="lp-hook-answer"><span>{t("WeCanWhen shows the answer on one screen: the hours you’re all free. Then one tap to book it, or a quick vote that actually ends.")}</span></p>
            </div>
          </div>
        </section>

        <section id="how" className="lp-section">
          <div className="lp-section-head">
            <h2>{t("From “sometime” to Saturday in three taps")}</h2>
          </div>
          <ol className="lp-steps">
            <li>
              <span className="lp-step-n bg-peri">1</span>
              <h3>{t("Share when you’re free")}</h3>
              <p>{t("Tap a day: “free evening”, “night shift”, or exact hours. Only free/busy is shared, never details.")}</p>
            </li>
            <li>
              <span className="lp-step-n bg-shared">2</span>
              <h3>{t("See the overlap")}</h3>
              <p>{t("WeCanWhen lines everyone up and highlights the windows you all share, longest first.")}</p>
            </li>
            <li>
              <span className="lp-step-n bg-social">3</span>
              <h3>{t("Make it happen")}</h3>
              <p>{t("Plan it in one tap, or put a few options to a vote. The winner goes straight into the calendar.")}</p>
            </li>
          </ol>
          <div className="lp-how-demo"><PlanLoop lang={lang} /></div>
        </section>

        <InstallShow />

        <TogetherHook lang={lang} />

        <section id="features" className="lp-section">
          <div className="lp-section-head">
            <h2>{t("Less “who’s doing what?”. More doing it together.")}</h2>
            <p>{t("Calendar, votes, shopping, chores and money for the people you live and plan with. No more five apps and a group chat.")}</p>
          </div>
          <FeatureShowcase lang={lang} />
        </section>

        <section className="lp-section lp-privacy">
          <div>
            <h2>{t("Your life isn’t content.")}</h2>
            <p>{t("WeCanWhen is a set of private rooms for the people you choose. It’s not a social network.")}</p>
          </div>
          <ul className="lp-checks">
            <li>{t("Only “free” or “busy” is shared, never event details")}</li>
            <li>{t("No ads, no tracking, no contact scraping")}</li>
            <li>{t("Stored in the EU, visible only to the members of each space")}</li>
          </ul>
        </section>

        <section id="pricing" className="lp-section">
          <div className="lp-section-head">
            <h2>{t("Free for the things that matter")}</h2>
          </div>
          <PricingPlans />
        </section>

        <section id="faq" className="lp-section lp-faq">
          <div className="lp-section-head"><h2>{t("Questions")}</h2></div>
          {faqs.map((f) => (
            <details key={f.q} name="faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </section>

        <section className="lp-final">
          <img src="/brand/icon.svg" alt="" width={72} height={72} />
          <h2>{t("Who are you making time for this week?")}</h2>
          <div className="lp-final-ctas">
            <OpenAppLink className="lp-btn lp-btn-lg lp-btn-light" />
            <Link href="/t" className="lp-btn lp-btn-lg lp-btn-outline">{t("Or send a free-time link")}</Link>
          </div>
        </section>
      </main>

      <SiteFooter lang={lang} />
    </div>
    </SiteLangProvider>
  );
}
