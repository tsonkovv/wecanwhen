import { formatLocale, tr } from "./i18n";

/**
 * The Pro status line (WCW-163, WCW-D99): one plain line every member of a
 * space sees wherever the space shows Pro. "Pro · paid by Ana · renews 19 Jan",
 * "Pro until 19 Jan, then Free · paid by Ana", "Lifetime Pro · paid by Ana",
 * "Free Pro trial · ends Mon". Built from `line` in space_billing_status, which
 * every member can read; the price stays with the payer.
 */
export interface ProLine {
  kind: "subscription" | "lifetime" | "comp" | "trial" | "gift";
  /** The payer's name in this space; null when they are not a member any more (or nobody pays). */
  payer: string | null;
  /** The person reading pays for it (shows Manage billing). */
  you_pay: boolean;
  ends_at: string | null;
  /** A subscription that charges again at ends_at. */
  renews: boolean;
}

const DAY = 86_400_000;

/** "Mon" within the coming week, else "19 Jan". */
function shortDate(iso: string, now: number, locale: string): string {
  const t = new Date(iso).getTime();
  return t - now < 6 * DAY && t >= now
    ? new Date(t).toLocaleDateString(locale, { weekday: "short" })
    : new Date(t).toLocaleDateString(locale, { day: "numeric", month: "short" });
}

export function proStatusLine(line: ProLine | null | undefined, now = Date.now(), locale = formatLocale()): string | null {
  if (!line) return null;
  const date = line.ends_at && !Number.isNaN(new Date(line.ends_at).getTime()) ? shortDate(line.ends_at, now, locale) : null;
  const who = line.you_pay ? tr("you pay") : line.payer ? tr("paid by {name}", { name: line.payer }) : null;
  const parts: (string | null)[] =
    line.kind === "lifetime" ? [tr("Lifetime Pro"), who]
    : line.kind === "comp" ? [tr("Pro, on us")]
    // Gift Pro (WCW-165): nobody in the space pays; a year gift ends, a lifetime gift doesn't.
    : line.kind === "gift" ? [date ? tr("Pro, a gift · until {date}", { date }) : tr("Lifetime Pro, a gift")]
    : line.kind === "trial" ? [tr("Free Pro trial"), date && tr("ends {date}", { date })]
    : line.renews || !date ? [tr("Pro"), who, date && line.renews ? tr("renews {date}", { date }) : null]
    : [tr("Pro until {date}, then Free", { date }), who];
  return parts.filter(Boolean).join(" · ");
}
