import type { CSSProperties } from "react";
import { Icon } from "@/components/Icon";
import { m, siteT, sitePrice, SITE_LANG_INFO, type SiteLang } from "@/lib/site";

/*
 * The offer, said plainly (Plamen 2026-12-18: "clear message to user what we
 * offer"), drawn instead of listed (2026-12-19: "more creative and better
 * designed"). Six coloured tiles, each with a small scene of the thing itself:
 * a poll with a winner, a list half ticked off, a chore dial changing hands, a
 * split receipt, a week with the shared evenings lit, a painted rota.
 * All CSS, no images, no script. Fictional people (initials only).
 * The scenes move, one after another on a shared 9 s loop (landing.css): the
 * poll fills and gets its winner, the list gets ticked, the pizza is split, the
 * rota is painted, the shared evenings light up; the chore dial turns a third
 * each time. Reduced motion shows the finished drawings, still.
 * The colours are fixed pastels with dark ink, so the tiles look the same in
 * light and dark themes.
 */

/** Short weekday names in the page's language; 2026-12-14 is a Monday. */
function weekdays(lang: SiteLang, width: "short" | "narrow") {
  const f = new Intl.DateTimeFormat(SITE_LANG_INFO[lang].tag, { weekday: width, timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2026, 11, 14 + i))));
}

/** A rota, three weeks: e early, l late, n night, o off. */
const ROTA = "eelloonneelloonneello";
/** Two people's evenings, Mon to Sun: 1 free, 0 busy. */
const WEEK = [[1, 0, 1, 1, 0, 1, 1], [0, 1, 1, 0, 0, 1, 1]];

export function WhatYouGet({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  const day = weekdays(lang, "short");
  const d1 = weekdays(lang, "narrow");
  const votes: [string, number][] = [[`${day[5]} 19:00`, 4], [`${day[6]} 12:00`, 2], [`${day[4]} 20:00`, 1]];
  return (
    <section id="inside" className="lp-section lp-g6">
      <h2>{t("What you get")}</h2>
      <ul>
        <li className="lp-g is-polls">
          <div className="lp-g-scene lp-g-poll" aria-hidden>
            {votes.map(([label, n], i) => (
              <p key={label} className={i === 0 ? "is-win" : undefined}>
                <span>{label}</span>
                <i style={{ inlineSize: `${n * 25}%` }} />
                <b>{i === 0 ? <Icon name="check" size={13} /> : n}</b>
              </p>
            ))}
          </div>
          <b>{t("Plans and polls")}</b>
          <span>{t("Vote, pick a date, done.")}</span>
        </li>
        <li className="lp-g is-groceries">
          <div className="lp-g-scene lp-g-list" aria-hidden>
            <p className="is-done"><i><Icon name="check" size={11} /></i>{t("Milk")}</p>
            <p className="is-done"><i><Icon name="check" size={11} /></i>{t("Bread")}</p>
            <p><i />{t("Eggs")}</p>
          </div>
          <b>{t("Groceries")}</b>
          <span>{t("One list for everyone.")}</span>
        </li>
        <li className="lp-g is-chores">
          <div className="lp-g-scene lp-g-dial" aria-hidden>
            <div className="lp-g-dial-ring">{["M", "A", "S"].map((n) => <i key={n}><b>{n}</b></i>)}</div>
            <span className="lp-g-dial-now" />
          </div>
          <b>{t("Chores and to-dos")}</b>
          <span>{t("Named, dated, in turns.")}</span>
        </li>
        <li className="lp-g is-costs">
          <div className="lp-g-scene lp-g-bill" aria-hidden>
            <p><span>{t("Pizza")}</span><b>{sitePrice(lang, "EUR", 42)}</b></p>
            <p className="lp-g-owes"><i>E</i><span>{sitePrice(lang, "EUR", 21)}<Icon name="arrowRight" size={13} /></span><i>N</i></p>
          </div>
          <b>{t("Shared costs")}</b>
          <span>{t("Who paid, who owes.")}</span>
        </li>
        <li className="lp-g is-shifts">
          <div className="lp-g-scene lp-g-rota" aria-hidden>
            {[...ROTA].map((c, i) => <i key={i} data-s={c} style={{ "--i": i } as CSSProperties} />)}
          </div>
          <b>{t("Shifts")}</b>
          <span>{t("A month painted in a minute.")}</span>
        </li>
        <li className="lp-g is-calendar">
          <div className="lp-g-scene lp-g-week" aria-hidden>
            {d1.map((d, i) => <span key={i}>{d}</span>)}
            {WEEK.flatMap((row, r) => row.map((free, i) => <i key={`${r}-${i}`} data-on={free && WEEK[1 - r][i] ? "both" : free ? "one" : undefined} />))}
          </div>
          <b>{t("Shared calendar")}</b>
          <span>{t("See when you’re all free.")}</span>
        </li>
      </ul>
      <p className="lp-get6-note">{t("Free to start. Private: only the people you invite see it.")}</p>
    </section>
  );
}
