import type { CSSProperties } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Go } from "@/components/landing/Go";
import { siteT, SITE_LANG_INFO, type SiteLang } from "@/lib/site";
import { StoryPrice } from "./StoryPrice";

/*
 * One story instead of a feature grid (Website v2, Plamen 2026-12-19): a week told in five
 * steps, each on its day, each a drawing of what the app does today: paint your shifts, see the
 * overlap with the best bet marked, a poll closes into a plan, the bill is split, the day is
 * kept as a photo. One sheet of glass with a row a day (a column a day on wide screens), like
 * the week in the app (WCW-D135). Each drawing plays once when you reach it (motion.css).
 * Fictional people (initials only). Website rule: claim only what's built.
 */

function weekdays(lang: SiteLang, width: "short" | "narrow") {
  const f = new Intl.DateTimeFormat(SITE_LANG_INFO[lang].tag, { weekday: width, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2026, 11, 14 + i))));
}

/** Three weeks of a rota: e early, l late, n night, o off. */
const ROTA = "eelloonneelloonneello";
/** Two people's evenings, Mon to Sun: 1 free, 0 busy. Both free on Wed and Sat. */
const WEEK = [[1, 0, 1, 1, 0, 1, 0], [0, 1, 1, 0, 0, 1, 1]];
/** Of those, the one to take: Saturday, which the poll then settles. */
const BEST = 5;

export function StoryFlow({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const day = weekdays(lang, "short");
  const d1 = weekdays(lang, "narrow");
  const votes: [string, number][] = [[`${day[5]} 19:00`, 4], [`${day[2]} 20:00`, 2], [`${day[6]} 12:00`, 1]];
  const lit = (r: number, i: number) => (WEEK[r][i] && WEEK[1 - r][i] ? "both" : WEEK[r][i] ? "one" : undefined);
  return (
    <section id="inside" className="lp-section lp-story">
      <h2>{t("One week, start to finish")}</h2>
      <ol className="lp-card">
        <li className="is-shifts">
          <div className="lp-g-scene lp-g-rota" aria-hidden>
            {[...ROTA].map((c, i) => <i key={i} data-s={c} style={{ "--i": i } as CSSProperties} />)}
          </div>
          <b className="lp-story-name">{t("Paint your shifts")}<small>{day[0]}</small></b>
          <span className="lp-story-say">{t("Early, late, night. A month in a minute.")}</span>
        </li>
        <li className="is-calendar">
          <div className="lp-g-scene lp-g-week" aria-hidden>
            {d1.map((d, i) => <span key={i}>{d}</span>)}
            {WEEK.flatMap((row, r) => row.map((_, i) => <i key={`${r}-${i}`} data-on={lit(r, i)} data-best={r === 0 && i === BEST ? "" : undefined} style={{ "--n": i > 3 ? 1 : 0 } as CSSProperties} />))}
          </div>
          <b className="lp-story-name">{t("See the overlap")}<small>{day[1]}</small></b>
          <span className="lp-story-say">{t("The evenings you’re both free, best bet first.")}<em className="lp-story-best">{t("Best bet: {day} evening", { day: day[BEST] })}</em></span>
        </li>
        <li className="is-polls">
          <div className="lp-g-scene lp-g-poll" aria-hidden>
            {votes.map(([label, n], i) => (
              <p key={label} className={i === 0 ? "is-win" : undefined}>
                <span>{label}</span>
                <i style={{ inlineSize: `${n * 25}%` }} />
                <b>{i === 0 ? <Icon name="check" size={11} /> : n}</b>
              </p>
            ))}
          </div>
          <b className="lp-story-name">{t("The poll closes")}<small>{day[3]}</small></b>
          <span className="lp-story-say">{t("The plan is set. No more “whatever works”.")}</span>
        </li>
        <li className="is-costs">
          <div className="lp-g-scene lp-g-bill" aria-hidden>
            <p><span>{t("Dinner")}</span><b><StoryPrice lang={lang} czk={1240} other={54} /></b></p>
            <p className="lp-g-owes"><i>E</i><span><StoryPrice lang={lang} czk={620} other={27} /><Icon name="arrowRight" size={12} /></span><i>N</i></p>
          </div>
          <b className="lp-story-name">{t("Split the bill")}<small>{day[5]}</small></b>
          <span className="lp-story-say">{t("Who paid, who owes.")}</span>
        </li>
        <li className="is-photo">
          <div className="lp-g-scene lp-g-photo" aria-hidden>
            <figure><i /><figcaption>{day[5]} ♥ 2</figcaption></figure>
          </div>
          <b className="lp-story-name">{t("Keep the day")}<small>{day[6]}</small></b>
          <span className="lp-story-say">{t("One photo of the day, just for your group.")}</span>
        </li>
      </ol>
    </section>
  );
}

/*
 * The shift-couple section (sales dispatch E2, Plamen 2026-12-19): who it is for,
 * then a real-looking week labelled as an example (no beta story with written
 * permission yet): a night-shift nurse and a day-job partner. Before: two
 * calendars in a chat, evenings missed. After: the overlap, two evenings found.
 * Then three things the app does today for rotas, and the free-time link.
 */
export function ExampleWeek({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const d1 = weekdays(lang, "narrow");
  // Mon to Sun. n night shift, e early, l late, o off. Evenings both free: Thu and Sun.
  const sam = "nnoenno";
  const alex = "llloelo";
  const both = [0, 0, 0, 1, 0, 0, 1];
  return (
    <section id="shifts" className="lp-section lp-ex">
      <h2>{t("When your rotas never line up")}</h2>
      <p className="lp-ex-lead">{t("Nurses, doctors, drivers, chefs, factory and hotel crews: two schedules that change every week.")}</p>
      <div className="lp-ex-show">
        <p className="lp-ex-kicker">{t("Example: a night-shift week, before and after")}</p>
        <div className="lp-card lp-ex-pair">
          <figure className="lp-ex-card is-before">
            <figcaption><b>{t("Before")}</b><span>{t("Two calendars, one group chat. “When are you off?”")}</span></figcaption>
            <div className="lp-ex-week" aria-hidden>
              {d1.map((d, i) => <span key={i}>{d}</span>)}
              {[...sam].map((c, i) => <i key={`a${i}`} data-s={c} />)}
              {[...alex].map((c, i) => <i key={`b${i}`} data-s={c} />)}
            </div>
            <p className="lp-ex-sum">{t("0 evenings planned")}</p>
          </figure>
          <figure className="lp-ex-card is-after">
            <figcaption><b>{t("After")}</b><span>{t("Both weeks in one place. The overlap is lit.")}</span></figcaption>
            <div className="lp-ex-week" aria-hidden>
              {d1.map((d, i) => <span key={i}>{d}</span>)}
              {both.map((on, i) => <i key={`c${i}`} data-on={on ? "both" : undefined} style={{ "--n": i > 4 ? 1 : 0 } as CSSProperties} />)}
            </div>
            <p className="lp-ex-sum">{t("2 evenings together found")}</p>
          </figure>
        </div>
      </div>
      <ul className="lp-ex-how">
        <li><b>{t("Paint the rota")}</b><span>{t("Early, late, night: a month of shifts in a minute.")}</span></li>
        <li><b>{t("See when you’re both off")}</b><span>{t("Find time lights up the evenings you share. Pro shows the exact hour, nights included.")}</span></li>
        <li><b>{t("Send one link")}</b><span>{t("They mark their free time without an account.")}</span></li>
      </ul>
      <Link href="/t" className="lp-btn lp-btn-lg lp-btn-main lp-ex-cta"><Go>{t("Make my free-time link")}</Go></Link>
    </section>
  );
}

/*
 * "Your Sunday minute" (Website v2): a habit made only of parts that exist
 * today: Today shows the week, a poll turns one idea into a plan, the photo of
 * the day keeps it. No streak or reminder claims until those are built.
 */
export function SundayMinute({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const steps = [
    { icon: "calendar" as const, b: t("Check the week"), s: t("Find time shows when you’re all free. Today shows what’s coming.") },
    { icon: "poll" as const, b: t("Pick one plan"), s: t("Start a poll. When it closes, it’s on the calendar.") },
    { icon: "camera" as const, b: t("Keep the moment"), s: t("Add the photo of the day after.") },
  ];
  return (
    <section className="lp-section lp-sunday">
      <h2>{t("Your Sunday minute")}</h2>
      <p className="lp-sunday-lead">{t("One minute, once a week. Enough to stop drifting apart.")}</p>
      <ol className="lp-card lp-rows">
        {steps.map((x) => (
          <li key={x.b}><span className="lp-tile"><Icon name={x.icon} size={20} /></span><b>{x.b}</b><span>{x.s}</span></li>
        ))}
      </ol>
    </section>
  );
}

/* Privacy and control (Website v2): four facts, each true in the app and the privacy page today. */
export function PrivacyControl({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const rows = [
    { icon: "lock" as const, b: t("Free or busy, nothing more"), s: t("Others see when, never what.") },
    { icon: "info" as const, b: t("Unknown is never free"), s: t("A time you haven’t shared is never counted as free.") },
    { icon: "shield" as const, b: t("Stored in the EU"), s: t("Frankfurt, Germany. No ads, never sold.") },
    { icon: "download" as const, b: t("Yours to take or delete"), s: t("Export or delete everything yourself, on the You tab.") },
  ];
  return (
    <section id="privacy" className="lp-section lp-ctl">
      <h2>{t("Private by default")}</h2>
      <ul className="lp-card lp-rows">
        {rows.map((r) => (
          <li key={r.b}><span className="lp-tile"><Icon name={r.icon} size={20} /></span><b>{r.b}</b><span>{r.s}</span></li>
        ))}
      </ul>
    </section>
  );
}
