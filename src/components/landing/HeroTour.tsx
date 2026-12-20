import { AppScreen, type ScreenName } from "./AppScreen";
import { TourPlay } from "./TourPlay";
import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * The hero's feature tour (Plamen 2026-12-18: "looks like we have only one
 * feature"). One phone, every part of the app: the real screen, one line on
 * what it does, and the feature names as tabs. The tabs come first, above the
 * phone (Plamen 2026-12-19: they were under it, so you had to scroll to find
 * them): one row that scrolls sideways on phones. Each tab fills like a story
 * bar while its screen is up, then the next one comes in.
 *
 * Works with no script: the screens are a sideways row that snaps, and the tabs
 * are links to them. TourPlay adds the autoplay and tab switching, and stops for
 * good the moment the visitor touches it. Screens are the real app with its
 * fictional demo data (scripts/landing-screens.mjs).
 *
 * Order (Plamen 2026-12-18: don't open with Find time): plans with people first,
 * then the home things, then the calendar.
 *
 * Then how people get in (invites) and the person's own page (You), Emilov's
 * slides from issue #191. To add a slide: one entry here, its screen in
 * AppScreen's ScreenName, its 3 strings in the 4 site languages.
 */
export const TOUR: { id: string; tab: string; line: string; screen: ScreenName; alt: string }[] = [
  { id: "polls", tab: m("Polls"), line: m("Vote on a time. The poll closes and the plan is set."), screen: "poll", alt: m("WeCanWhen poll “Weekend dinner?” with Sunday 19:00 leading on 4 votes") },
  { id: "groceries", tab: m("Groceries"), line: m("One shared list. Nobody buys the milk twice."), screen: "home", alt: m("WeCanWhen grocery list in the Home space: oat milk ×2, bread, tomatoes, coffee beans") },
  { id: "split", tab: m("Split costs"), line: m("Who paid, who owes, settled in the fewest payments."), screen: "split", alt: m("WeCanWhen expenses: balances showing who gets back and who owes") },
  { id: "chores", tab: m("Chores"), line: m("Chores take turns, so nobody has to nag."), screen: "chores", alt: m("WeCanWhen tasks: clean kitchen today, take the bins out weekly in turns, return parcel") },
  { id: "find-time", tab: m("Find time"), line: m("See when everyone is free. Night shifts included."), screen: "find-time", alt: m("WeCanWhen Find time: a week grid for you and Jamie with the days you are both free ticked") },
  { id: "budget", tab: m("Budget"), line: m("A monthly budget, and what’s left to spend today."), screen: "budget", alt: m("WeCanWhen monthly budget for Home: €23 a day for the 16 days left, who paid what, and lines for rent, bills, groceries and eating out") },
  { id: "shifts", tab: m("Shifts"), line: m("Paint a month of shifts in a minute."), screen: "paint", alt: m("WeCanWhen Paint shifts: a month painted with early, late, night and off days") },
  { id: "invites", tab: m("Invites"), line: m("Send a link. They join from their own phone."), screen: "invite", alt: m("WeCanWhen invite: Join “Home”, Emma invited you to plan together, with your name and email to join") },
  { id: "you", tab: m("You"), line: m("Your name, reminders and backup in one place."), screen: "you", alt: m("WeCanWhen You page: Emma in 3 spaces, setup steps, Pro, and settings for notifications and currency") },
];

/**
 * The hero shows three of them (Plamen's site brief 2026-12-19: at most three
 * highlights above the fold: Find time, plans and polls, groceries and chores).
 * The week as a story is drawn right under the hero (StoryFlow.tsx).
 */
export const HERO_SLIDES = ["find-time", "polls", "groceries"];

export function HeroTour({ lang = "en", only }: { lang?: SiteLang; only?: string[] }) {
  const t = siteT(lang);
  const tour = only ? only.map((id) => TOUR.find((s) => s.id === id)).filter((s) => !!s) : TOUR;
  return (
    <div className="lp-tour" aria-roledescription={t("carousel")} aria-label={t("Everything in WeCanWhen")}>
      <TourPlay />
      <nav className="lp-tour-tabs" aria-label={t("Features")}>
        {tour.map((s, i) => (
          <a key={s.id} href={`#tour-${s.id}`} className="lp-tour-tab" aria-current={i === 0 ? "true" : undefined} data-i={i}>
            <span>{t(s.tab)}</span>
            <i aria-hidden />
          </a>
        ))}
      </nav>
      <div className="lp-tour-stage">
        <ul className="lp-tour-track">
          {tour.map((s, i) => (
            <li key={s.id} id={`tour-${s.id}`} className="lp-tour-slide" aria-label={t("{n} of {total}", { n: i + 1, total: tour.length })}>
              <p className="lp-tour-line">{t(s.line)}</p>
              <AppScreen name={s.screen} alt={t(s.alt)} className="lp-screen-hero" eager={i === 0} lang={lang} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
