"use client";
import Link from "next/link";
import { FOUNDING_ENDS, FOUNDING_LIFETIME_CAP, LADDER_PRICES, type LadderCurrency } from "@/lib/domain/priceLadder";
import { SITE_LANG_INFO, sitePrice, type SiteLang } from "@/lib/site/t";
import { useSiteT } from "./SiteLang";
import { useLifetimeOffer } from "./useLifetimeOffer";
import { notePlanPick } from "./planPick";

/**
 * The founding lifetime offer in Pricing, drawn as a paper ticket (the same paper
 * family as the invite cards). Facts only from WCW-D89 and the lifetime terms
 * Plamen approved (PR 257): one payment, Pro for one group while WeCanWhen runs,
 * new Pro features included, 300 groups, ends 31 March, 14-day refund if Pro unused.
 * The "places left" line appears only with the server's count, from COUNT_FROM sales on.
 * The button opens the Pro page with lifetime picked (`/app/pro?plan=lifetime`,
 * WCW-D92: buyable any time; Pro page is Emilov's, PR 276).
 */
/**
 * The claimed counter (site brief 2026-12-19: "x of 100 founding lifetime claimed",
 * real number only) shows from the first sale: "0 of 100 claimed" says nobody bought,
 * while "For the first 100 groups" already says it's limited.
 */
const COUNT_FROM = 1;

export function LifetimeTicket({ currency }: { currency: LadderCurrency }) {
  const { lang, t } = useSiteT();
  const o = useLifetimeOffer(currency);
  if (!o.open) return null;
  // Keep "1 990 Kč" and "99 $" on one line wherever they sit in a sentence.
  const price = keep(sitePrice(lang, currency, o.amount));
  const later = keep(sitePrice(lang, currency, LADDER_PRICES[currency].foundingLifetime));
  const fmt = (n: number) => new Intl.NumberFormat(SITE_LANG_INFO[lang].tag).format(n);
  const filled = o.sold === null ? 0 : Math.min(1, Math.max(0, 1 - o.leftAtPrice / o.stepSize));
  return (
    <article id="lifetime" className="lp-ticket" aria-labelledby="lp-ticket-title">
      <div className="lp-ticket-stub">
        {/* Pricing dispatch 2026-12-19: "Founding patron" framing; the plan stays the founding lifetime. */}
        <p className="lp-ticket-kicker">{t("Founding lifetime")}</p>
        <h3 id="lp-ticket-title">{t("Founding patron")}</h3>
        <p className="lp-ticket-price"><span>{price}</span><small>{t("once")}</small></p>
        <p className="lp-ticket-step">
          {o.early
            ? t("For the first {count} groups. Then {price}.", { count: o.stepSize, price: later })
            : t("Only {cap} groups in all.", { cap: fmt(FOUNDING_LIFETIME_CAP) })}
        </p>
        {o.sold !== null && o.stepSize - o.leftAtPrice >= COUNT_FROM && (
          <div className="lp-ticket-count">
            <span className="lp-ticket-meter" aria-hidden="true"><i style={{ transform: `scaleX(${filled})` }} /></span>
            <span>{t("{sold} of {count} founding lifetime claimed", { sold: fmt(o.stepSize - o.leftAtPrice), count: fmt(o.stepSize) })}</span>
          </div>
        )}
      </div>
      <div className="lp-ticket-body">
        <p className="lp-ticket-lead">{t("Pay once. Pro for your group for as long as WeCanWhen runs, new Pro features included.")}</p>
        <p className="lp-ticket-ends">{t("Ends {date}. No extension.", { date: endsLabel(lang) })}</p>
        <Link href="/app/pro?plan=lifetime" className="lp-btn lp-btn-ink" onClick={() => notePlanPick("lifetime")}>{t("Get founding lifetime")}</Link>
        <p className="lp-ticket-small">
          {t("Sign up free, pick your group and pay once. Or try Pro free for 7 days first. 14-day refund if you haven’t used Pro.")}{" "}
          <Link href="/terms#lifetime">{t("Lifetime terms")}</Link>
        </p>
      </div>
    </article>
  );
}

const keep = (s: string) => s.replace(/\s/g, "\u00a0");

/** "31 March 2027", "31. března 2027": when the founding offers end, in the page's language. */
export function endsLabel(lang: SiteLang): string {
  return new Date(`${FOUNDING_ENDS}T12:00:00Z`).toLocaleDateString(SITE_LANG_INFO[lang].tag, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/\.$/, "");
}
