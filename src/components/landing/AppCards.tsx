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

/** An evening as the free-time link counts it (PART_HOURS in domain/together.ts): the card leads there. */
const EVENING = "18:00–24:00";

/**
 * The next time you're both free: two people's evenings and the part they share. The link works
 * in mornings, afternoons and evenings, so the card shows an evening and not made-up hours
 * (WCW-240), and says who picks the time. No drawn buttons: the whole card is one link to the
 * place where you'd start, the free-time link.
 */
export function EveningCard({ lang = "en", href = "/t" }: { lang?: SiteLang; href?: string }) {
  const t = siteT(lang);
  return (
    <Link href={href} className="ac ac-evening" aria-label={`${t("Next evening together")}. ${t("Example")}: ${t("Tomorrow")}, ${EVENING}. ${t("You pick the exact time together.")} ${t("Make my free-time link")}`}>
      <span className="ac-top"><span>{t("Next evening together")}</span><span className="ac-space">{t("Example")}</span></span>
      <span className="ac-big">{t("Tomorrow")}</span>
      <span className="ac-when"><Tomorrow tag={SITE_LANG_INFO[lang].tag} /><span className="ac-hours">{EVENING}</span></span>
      <span className="ac-ovl">
        <span className="ac-lane is-a"><span className="ac-face is-a">A</span><span className="ac-bar" /></span>
        <span className="ac-lane is-j"><span className="ac-face is-j">J</span><span className="ac-bar" /></span>
        <span className="ac-both"><b>{t("Evening")}</b></span>
      </span>
      <span className="ac-hour">{t("You pick the exact time together.")}</span>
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
      {from && <span className="ac-top"><span className="ac-space"><i />{from}</span></span>}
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
      <span className="ac-top"><span>Total</span><span className="ac-space"><i />Lisbon trip</span></span>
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
