import { Icon } from "@/components/Icon";
import { m, siteT, type SiteLang } from "@/lib/site";

/*
 * Free next to Pro, one line per thing (Plamen 2026-12-18). Not a tick-list:
 * each row says what you get free and what Pro turns it into. Only facts that
 * PricingPlans.tsx already lists (Emilov owns plans and prices): change a row
 * here only together with that list. No prices here; they are in the cards below.
 */
const ROWS: { what: string; free: string; pro: string }[] = [
  { what: m("People"), free: m("Up to 4 in a space"), pro: m("Up to 8") },
  { what: m("Find time"), free: m("The week at a glance"), pro: m("Day by day, down to the hour") },
  { what: m("To-dos"), free: m("Shared lists and chores"), pro: m("With a time, a place and notes") },
  { what: m("Money"), free: m("Split costs, by item too"), pro: m("Plus a monthly budget, live") },
  { what: m("Today"), free: m("Everything due, on one screen"), pro: m("Arranged your way") },
];

export function FreeVsPro({ lang = "en" }: { lang?: SiteLang }) {
  const t = siteT(lang);
  return (
    <section id="compare" className="lp-section lp-vs">
      <h2>{t("Free gets you going. Pro goes further.")}</h2>
      <table className="lp-vs-table">
        <caption className="sr-only">{t("Free and Pro compared")}</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">{t("Free")}</th>
            <th scope="col"><Icon name="star" size={16} /> Pro</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r.what}>
              <th scope="row"><span>{t(r.what)}</span></th>
              <td>{t(r.free)}</td>
              <td>{t(r.pro)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lp-vs-note">{t("Pro covers one shared space, and everyone in it gets it. Try it 7 days free, no card.")}</p>
    </section>
  );
}
