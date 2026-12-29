"use client";
/**
 * A shared cost as a little paper receipt on top of its form (WCW-228), like the one the website
 * shows: what it was, what it came to, and what goes to whoever paid. It follows the form as you
 * change it and always keeps its height, so nothing under a finger moves. Once what it says is
 * saved, the whole slip is a button to the picture you can share.
 */
import { Icon } from "@astryxdesign/core/Icon";
import { Face } from "@/components/ui/Face";
import { glyph } from "@/components/ui/glyph";
import { goesTo } from "@/lib/billText";
import type { Bill } from "@/lib/domain/bill";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { formatLocale, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { openReceipt } from "@/lib/shareCards";
import type { State } from "@/lib/store";

const FACES = 4;

export function MiniReceipt({ s, costId, title, totalMinor, currency, paidBy, bill, isSaved }: {
  s: State;
  costId: string;
  title: string;
  totalMinor: number;
  currency: Currency;
  paidBy: string;
  /** What the form splits right now; null once it is nobody else's. */
  bill: Bill | null;
  /** The slip says what is saved, so it can be shared. */
  isSaved: boolean;
}) {
  const total = formatMoney({ amountMinor: totalMinor, currency }, formatLocale());
  const from = bill?.rows.map((r) => r.from) ?? [];
  const shown = from.length > FACES ? from.slice(0, FACES - 1) : from;
  return (
    <button
      type="button"
      className="bill-mini"
      {...pressable}
      disabled={!isSaved}
      aria-label={`${tr("Share as a receipt")}: ${title}, ${total}`}
      onClick={() => { haptic("tap"); openReceipt({ costId }); }}
    >
      <span className="bill-mini-paper">
        <span className="bill-mini-top"><span className="bill-mini-what">{title}</span><span className="bill-mini-total">{total}</span></span>
        <span className="bill-mini-parts">
          {bill && (
            <>
              <span className="bill-mini-faces">
                {shown.map((id) => <Face key={id} s={s} id={id} size="sm" tooltip={false} />)}
                {from.length > shown.length && <span className="bill-mini-more">+{from.length - shown.length}</span>}
              </span>
              <span className="bill-mini-sum">{goesTo(bill)} <Icon icon={glyph("arrowRight")} size="sm" /></span>
            </>
          )}
          <Face s={s} id={paidBy} size="sm" tooltip={false} />
          <span className="poll-mini-share bill-mini-share" data-off={isSaved ? undefined : ""}><Icon icon={glyph("share")} size="sm" /> {tr("Share")}</span>
        </span>
      </span>
    </button>
  );
}
