import { Icon, type IconName } from "@/components/Icon";
import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * The offer, said plainly (Plamen 2026-12-18: "clear message to user what we
 * offer"): six things, a name and a few words each, readable in one look.
 * The poster above shows them moving; this is the list you can scan.
 */
const ITEMS: { icon: IconName; tone: string; name: string; line: string }[] = [
  { icon: "poll", tone: "coral", name: m("Plans and polls"), line: m("Vote, pick a date, done.") },
  { icon: "cart", tone: "lime", name: m("Groceries"), line: m("One list for everyone.") },
  { icon: "checkCircle", tone: "lilac", name: m("Chores and to-dos"), line: m("Named, dated, in turns.") },
  { icon: "wallet", tone: "sky", name: m("Shared costs"), line: m("Who paid, who owes.") },
  { icon: "calendar", tone: "lilac", name: m("Shared calendar"), line: m("See when you’re all free.") },
  { icon: "clock", tone: "coral", name: m("Shifts"), line: m("A month painted in a minute.") },
];

export function WhatYouGet({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  return (
    <section id="inside" className="lp-section lp-get6">
      <h2>{t("What you get")}</h2>
      <ul>
        {ITEMS.map((i) => (
          <li key={i.name}>
            <span className={`lp-get6-icon is-${i.tone}`} aria-hidden><Icon name={i.icon} size={22} /></span>
            <b>{t(i.name)}</b>
            <span>{t(i.line)}</span>
          </li>
        ))}
      </ul>
      <p className="lp-get6-note">{t("Free to start. Private: only the people you invite see it.")}</p>
    </section>
  );
}
