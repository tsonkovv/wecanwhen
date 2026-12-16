import Link from "next/link";
import { Icon } from "@/components/Icon";
import { AppScreen, type ScreenName } from "./AppScreen";
import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * Free Together (/t) as the hook, shown as the real walkthrough: pick your
 * times, send the link, get the card, keep it as a shared space. Every picture
 * is the real screen (scripts/landing-screens.mjs). Plain server-rendered
 * markup in the landing's own style: no client JS (the Astryx version cost the
 * landing about 90 KB of compressed script, review 2026-12-16).
 */
const steps: { t: string; d: string; screen?: ScreenName; alt: string }[] = [
  { t: m("Tap when you’re free"), d: m("Mornings, afternoons, evenings, nights. About 30 seconds."), screen: "together-pick", alt: m("Free Together: tap the times you’re free this week") },
  { t: m("Send one link"), d: m("WhatsApp, iMessage, anywhere. They answer in the browser: no app, no sign-up."), screen: "together-link", alt: m("Your link is ready: send it to your person") },
  { t: m("Get your card"), d: m("The evenings you’re both free light up. Save the picture for your story or the group."), alt: m("The shareable Free Together picture: Alex and Sam, 2 evenings together this week, with the week grid") },
  { t: m("Keep it together"), d: m("One tap makes it a shared space. Add your email and a code we send you to sync it, invite the others with a link, and plans, votes and lists stay up to date on everyone’s phone."), screen: "together-kept", alt: m("Kept in WeCanWhen: both weeks in Find time, with the evenings you share") },
];

export function TogetherHook({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  return (
    <section id="together" className="lp-section" aria-labelledby="together-h">
      <div className="lp-together-hook">
        <div className="lp-together-copy">
          <span className="lp-tag">{t("New · no app, no sign-up")}</span>
          <h2 id="together-h">{t("Make a card. Send a link. You’re planning together.")}</h2>
          <p className="lp-lead">{t("Free Together is the fastest way to answer “when are you free?”. Friends answer without the app or an account, and when you want more, joining takes an email and a one-time code. No passwords.")}</p>
          <div className="lp-cta-row">
            <Link href="/t" className="lp-btn lp-btn-lg">{t("Make my free-time link")} <Icon name="arrowRight" size={18} /></Link>
            <Link href="/app" className="lp-btn lp-btn-lg lp-btn-ghost">{t("Or plan with your whole group")}</Link>
          </div>
        </div>
        <ol className="lp-walk" aria-label={t("How Free Together works")}>
          {steps.map((s, i) => (
            <li key={s.t}>
              {s.screen ? (
                <AppScreen name={s.screen} alt={t(s.alt)} />
              ) : (
                <img className="lp-walk-card" src="/images/app/together-card.webp" width={540} height={960} loading="lazy" decoding="async" alt={t(s.alt)} />
              )}
              <div className="lp-walk-text">
                <span className="lp-walk-n" aria-hidden>{i + 1}</span>
                <div>
                  <h3>{t(s.t)}</h3>
                  <p>{t(s.d)}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
