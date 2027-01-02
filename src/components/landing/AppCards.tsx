import Link from "next/link";
import { Icon } from "@/components/Icon";
import { siteT, SITE_LANG_INFO, type SiteLang } from "@/lib/site";
import { Tomorrow } from "./Tomorrow";

/*
 * Pieces of the app on the website (WCW-221, WCW-D135): what the app shows, drawn in its own
 * colours (site.css .ac), so a visitor meets on the first screen what they get after it.
 * Drawn, not photographed: the photos of the app had gone out of date without anyone noticing,
 * and a drawing follows light, dark and the page's language by itself.
 * Fictional people and things only; website rule: show only what the app does today.
 */

/** "4 h", "4 godz.": how the app writes the hours you share. */
const HOURS = 4;

/**
 * The next time you're both free, with the hours that make it: Today says it in one row and its
 * Timeline draws the hours, here they are one picture. The drawn buttons aren't separate
 * controls: the whole card is one link to the place where you'd start, the free-time link.
 */
export function EveningCard({ lang = "en", href = "/t" }: { lang?: SiteLang; href?: string }) {
  const t = siteT(lang);
  return (
    <Link href={href} className="ac ac-evening" aria-label={`${t("Make my free-time link")}. ${t("Example")}: ${t("Next evening together")}, ${t("Tomorrow")}, 17:00–21:00`}>
      <span className="ac-top"><span>{t("Next evening together")}</span><span className="ac-space"><i />{t("Home")}</span></span>
      <span className="ac-big">{t("Tomorrow")}</span>
      <span className="ac-when"><Tomorrow tag={SITE_LANG_INFO[lang].tag} />17:00–21:00</span>
      <span className="ac-ovl">
        <span className="ac-lane is-a"><span className="ac-face is-a">A</span><span className="ac-bar" /></span>
        <span className="ac-lane is-j"><span className="ac-face is-j">J</span><span className="ac-bar" /></span>
        <span className="ac-both"><b>{t("{h} h", { h: HOURS })}</b></span>
      </span>
      <span className="ac-acts"><span className="ac-go"><Icon name="plus" size={18} />{t("Plan something")}</span><span>{t("All free times")}</span></span>
    </Link>
  );
}

type Item = { name: string; more?: string; count?: string; done?: boolean };

/** The shared shopping list. */
export function ListCard({ title, items, label }: { title: string; items: Item[]; label?: string }) {
  return (
    <div className="ac" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <span className="ac-title"><Icon name="cart" size={20} />{title}<em>{items.filter((x) => !x.done).length}</em></span>
      <span className="ac-rows">
        {items.map((x) => (
          <span key={x.name} className={`ac-row${x.done ? " is-done" : ""}`}>
            <span className="ac-box">{x.done && <Icon name="check" size={14} />}</span>
            <span>{x.name}{x.more && <small>{x.more}</small>}</span>
            {x.count && <small>{x.count}</small>}
          </span>
        ))}
      </span>
    </div>
  );
}

type Vote = { when: string; who?: string; n: number };

/** A poll that closes by itself. `most`: how many could have voted, so the longest bar isn't always full. */
export function PollCard({ title, votes, most, from, closes, label }: { title: string; votes: Vote[]; most: number; from?: string; closes?: { label: string; day: string }; label?: string }) {
  return (
    <div className="ac" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {closes && <span className="ac-stamp">{closes.label}<b>{closes.day}</b></span>}
      {from && <span className="ac-top"><span className="ac-space"><i className="is-crew" />{from}</span></span>}
      <span className="ac-title">{!from && <Icon name="poll" size={20} />}{title}</span>
      <span className="ac-rows">
        {votes.map((v) => (
          <span key={v.when} className="ac-vote">
            <span className="ac-vote-line"><span>{v.when}</span><b>{v.n}</b></span>
            {v.who && <small>{v.who}</small>}
            <span className="ac-meter"><i style={{ width: `${(v.n / most) * 100}%` }} /></span>
          </span>
        ))}
      </span>
    </div>
  );
}

type Cost = { what: string; who: string; amount: string };

/** What a group spent together and what comes back to you. */
export function CostsCard({ total, back, costs, label }: { total: string; back: string; costs: Cost[]; label: string }) {
  return (
    <div className="ac" role="img" aria-label={label}>
      <span className="ac-top"><span>Total</span><span className="ac-space"><i className="is-crew" />Lisbon trip</span></span>
      <span className="ac-sum"><b>{total}</b><small>{back}</small></span>
      <span className="ac-rows">
        {costs.map((c) => (
          <span key={c.what} className="ac-row is-cost">
            <span>{c.what}<small>{c.who}</small></span>
            <b>{c.amount}</b>
          </span>
        ))}
      </span>
    </div>
  );
}
