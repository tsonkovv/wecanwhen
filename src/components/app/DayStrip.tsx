"use client";
/**
 * The free Pro days as a ticket strip: one box per day, and one more for the day the space is Free
 * again. Days gone are inked, today is stamped, the reminder's day carries a bell. The words under it
 * name the real dates. The Pro page and the offer sheets share it, so they can't count differently (WCW-252).
 */
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { fmtDateShort, isoFromMs } from "@/lib/dates";
import type { TrialDays } from "@/lib/domain/proCheckout";
import { useI18n } from "@/lib/i18n";
import "./ProMoments.css";

export function DayStrip({ t }: { t: TrialDays }) {
  const { tr } = useI18n();
  const date = (ms: number) => fmtDateShort(isoFromMs(ms));
  return (
    <div className="pm-strip">
      <ol className="pm-days" aria-hidden style={{ ["--pm-n" as string]: t.days + 1 }}>
        {Array.from({ length: t.days }, (_, i) => i + 1).map((d) => (
          <li key={d} className="pm-day" data-past={d < t.today ? "" : undefined} data-today={d === t.today ? "" : undefined} data-remind={d === t.remind ? "" : undefined}>
            {d === t.remind && d > t.today ? <Icon icon={glyph("bell")} size="sm" /> : d <= t.today ? <Icon icon={glyph("check")} size="sm" /> : <span>{d}</span>}
          </li>
        ))}
        <li className="pm-day" data-last=""><Icon icon={glyph("home")} size="sm" /></li>
      </ol>
      <ul className="pm-legend">
        <li><span className="pm-key" data-today aria-hidden /> {t.today === 1 ? tr("Pro from today") : tr("Today")}</li>
        {t.today < t.remind && <li><span className="pm-key" data-remind aria-hidden /> {tr("Reminder {date}", { date: date(t.remindAt) })}</li>}
        <li><span className="pm-key" data-last aria-hidden /> {tr("Free again {date}", { date: date(t.endsAt) })}</li>
      </ul>
    </div>
  );
}
