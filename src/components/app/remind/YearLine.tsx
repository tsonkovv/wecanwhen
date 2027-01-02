"use client";
/**
 * The year ahead as a string with a label hanging for everything to remember (WCW-224): a look
 * tells which months are quiet and what comes first. Two halves of six months, one under the
 * other on a phone, so every month is wide enough to tap. The list under it says the same in words.
 */
import type { CSSProperties } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { glyph } from "@/components/ui/glyph";
import { monthName, monthShort } from "@/components/app/budget/read";
import { remindOf, stageOf, yearAhead, type Reminding } from "@/lib/domain/remind";
import { capital, tr } from "@/lib/i18n";
import { lookOf } from "@/lib/remindText";

/** Labels that fit under one month; the rest are a number. */
const FIT = 3;
/** How far the string hangs down over a month, 0 at its ends to 1 in the middle. */
const sagAt = (i: number) => { const x = (i + 0.5) / 6; return 4 * x * (1 - x); };

export function YearLine({ list, today, onOpen }: { list: Reminding[]; today: string; /** the reminders of the month you tapped, soonest first */ onOpen: (ids: string[]) => void }) {
  const months = yearAhead(list, today);
  return (
    <div className="year-line" role="group" aria-label={tr("The year ahead")}>
      {[months.slice(0, 6), months.slice(6)].map((half) => (
        <div className="year-half" key={half[0].month}>
          <svg className="year-string" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 20 100 0" vectorEffect="non-scaling-stroke" /></svg>
          {half.map(({ month, on }, i) => {
            const name = <span className="year-name"><Text type="supporting" color={on.length || month === today.slice(0, 7) ? "primary" : "secondary"} weight={month === today.slice(0, 7) ? "bold" : "normal"}>{capital(monthShort(month))}</Text></span>;
            const style = { "--sag": sagAt(i) } as CSSProperties;
            if (!on.length) return <span className="year-month" key={month} style={style} aria-hidden="true">{name}</span>;
            const shown = on.slice(0, on.length > FIT ? FIT - 1 : FIT);
            return (
              <button type="button" className="year-month" key={month} style={style} aria-label={`${capital(monthName(month))}: ${on.map((x) => x.t.title).join(", ")}`} onClick={() => onOpen([...new Set(on.map((x) => x.id))])}>
                {name}
                <span className="year-hang">
                  {shown.map(({ id, date, t }) => (
                    // The label of its next date is solid; the ones after it, months later, are only outlined.
                    <span key={`${id}-${date}`} className={`year-tag hue-${lookOf(remindOf(t)?.about).hue}`} data-again={date !== t.due || undefined} data-up={(date === t.due && stageOf(t, today) !== "rest") || undefined}>
                      <Icon icon={glyph(lookOf(remindOf(t)?.about).icon)} size="sm" color="inherit" />
                    </span>
                  ))}
                  {on.length > shown.length && <span className="year-more"><Text type="supporting" color="secondary" hasTabularNumbers>+{on.length - shown.length}</Text></span>}
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
