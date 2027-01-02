"use client";
import { nextDayOf } from "@/lib/domain/together";
import { dayMonth, weekdayShort } from "@/lib/together";
import { haptic } from "@/lib/prefs";
import { atLocal, clockFormat, fmtDateLong, fmtTimeShort, todayISO } from "@/lib/dates";
import { msg, tr, trc } from "@/lib/i18n";

const PART_LABEL = [msg("Morning"), msg("Afternoon"), msg("Evening"), msg("Night")];
/** The hours of each part (PART_HOURS in the domain module), by the clock this phone reads: "18–24", or "6 PM–12". */
const partHint = (k: number) => {
  if (clockFormat() === "24h") return ["6–12", "12–18", "18–24", "0–6"][k];
  const six = fmtTimeShort(atLocal("2026-01-05", k === 0 || k === 3 ? "06:00" : "18:00"));
  return k % 2 ? `12–${six}` : `${six}–12`;
};
/** Column names short enough for a 320 px phone (review 2026-12-16: "PopołudnieWieczór" ran together). */
const partShort = () => [trc("part of day, short", "Morn."), trc("part of day, short", "Aft."), trc("part of day, short", "Eve."), trc("part of day, short", "Night")];

/**
 * The week as 7 rows (days) × 4 parts. Editable: each block is a toggle, a day
 * name toggles the whole day, a part name toggles that part all week.
 * Read-only (result): shared blocks in lime, blocks some people have free show "2/3".
 */
export function WeekGrid({
  days,
  free,
  onChange,
  counts,
  total,
  reveal,
  ended = [],
}: {
  /** the link's days, in order (7, 14, or the weekend days) */
  days: string[];
  /** editable mode: this person's blocks */
  free?: boolean[];
  onChange?: (next: boolean[]) => void;
  /** result mode: how many people are free per block */
  counts?: number[];
  total?: number;
  reveal?: boolean;
  /** blocks that are over (WCW-247): shown, never picked or counted */
  ended?: boolean[];
}) {
  const editable = !!(free && onChange);
  const set = (blocks: number[], on: boolean) => {
    if (!free || !onChange) return;
    const next = free.slice();
    blocks.forEach((i) => (next[i] = on));
    haptic(on ? "tap" : "select");
    onChange(next);
  };
  const toggleAll = (all: number[]) => {
    const blocks = all.filter((i) => !ended[i]);
    set(blocks, !blocks.every((i) => free?.[i]));
  };
  let revealIndex = 0;
  const today = todayISO();
  return (
    <div className={`ft-grid${reveal ? " ft-reveal" : ""}`} role={editable ? "group" : "table"} aria-label={editable ? tr("Your free time this week") : tr("Shared free time this week")}>
      <div className="ft-row ft-head" role={editable ? undefined : "row"}>
        <span role={editable ? undefined : "columnheader"} />
        {PART_LABEL.map((label, k) =>
          editable ? (
            <button key={label} type="button" className="ft-colhead" onClick={() => toggleAll(days.map((_, d) => d * 4 + k))} aria-label={tr("{part} every day", { part: tr(label) })}>
              <PartName label={label} k={k} />
              <small>{partHint(k)}</small>
            </button>
          ) : (
            <span key={label} className="ft-colhead" role="columnheader">
              <PartName label={label} k={k} />
              <small>{partHint(k)}</small>
            </span>
          ),
        )}
      </div>
      {days.map((date, d) => {
        const blocks = [0, 1, 2, 3].map((k) => d * 4 + k);
        // Neighbouring marked blocks in a day join into one run, so "free all afternoon and evening" reads as one bar.
        const lit = (k: number) => k >= 0 && k < 4 && (editable ? !!free![d * 4 + k] : !!total && (counts?.[d * 4 + k] ?? 0) === total);
        const join = (k: number) => (lit(k) ? `${lit(k - 1) ? " join-l" : ""}${lit(k + 1) ? " join-r" : ""}` : "");
        return (
          <div
            key={date}
            // A new week (2 weeks) or the next weekend (weekends) starts with a little air above it.
            className={`ft-row${date === today ? " is-today" : ""}${d > 0 && (!nextDayOf(days[d - 1], date) || d === 7) ? " is-break" : ""}`}
            role={editable ? undefined : "row"}
          >
            {editable ? (
              <button type="button" className="ft-day" onClick={() => toggleAll(blocks)} aria-label={tr("All of {day}", { day: fmtDateLong(date) })}>
                <b>{weekdayShort(date)}</b>
                <small>{date === today ? tr("Today") : dayMonth(date)}</small>
              </button>
            ) : (
              <span className="ft-day" role="rowheader">
                <b>{weekdayShort(date)}</b>
                <small>{dayMonth(date)}</small>
              </span>
            )}
            {blocks.map((i, k) => {
              // Said in full: two weeks have two Sundays, and only the column heads say when an evening is (WCW-249).
              const label = `${fmtDateLong(date)}, ${tr(PART_LABEL[k])} ${partHint(k)}`;
              if (ended[i]) {
                const over = `${label}: ${trc("a time that has passed", "over")}`;
                return editable
                  ? <button key={i} type="button" className="ft-cell is-over" disabled aria-label={over} />
                  : <span key={i} role="cell" className="ft-cell is-over" aria-label={over} />;
              }
              if (editable) {
                const on = !!free![i];
                return (
                  <button key={i} type="button" className={`ft-cell${join(k)}`} aria-pressed={on} aria-label={`${label}: ${on ? tr("free") : tr("not free")}`} onClick={() => set([i], !on)}>
                    {on ? <Check /> : <PartGlyph k={k} />}
                  </button>
                );
              }
              const n = counts?.[i] ?? 0;
              const all = !!total && n === total;
              const style = all ? ({ "--i": revealIndex++ } as React.CSSProperties) : undefined;
              return (
                <span key={i} role="cell" className={`ft-cell${all ? ` is-shared${join(k)}` : n > 0 ? " is-some" : ""}`} style={style} aria-label={`${label}: ${all ? tr("everyone free") : n > 0 ? tr("{n} of {total} free", { n, total: total ?? 0 }) : tr("nobody free")}`}>
                  {all ? <Check /> : n > 0 && total! > 2 ? `${n}/${total}` : null}
                </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Check() {
  return (
    <svg className="ft-tick" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/** The full part-of-day name, swapped for the short one on narrow phones (CSS: .ft-part-short). */
function PartName({ label, k }: { label: string; k: number }) {
  return (
    <>
      <span className="ft-part-long">{tr(label)}</span>
      <span className="ft-part-short" aria-hidden>{partShort()[k]}</span>
    </>
  );
}

/**
 * A faint drawing of the part of the day in each empty block (sunrise, sun, sunset, moon),
 * so the grid reads as a week of mornings and nights instead of a wall of boxes.
 */
function PartGlyph({ k }: { k: number }) {
  return (
    <svg className="ft-glyph" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {k === 0 && (
        <>
          <path d="M5 17a7 7 0 0 1 14 0" />
          <path d="M3 20h18M12 6.5V4M6.3 9.3 4.8 7.8M17.7 9.3l1.5-1.5" />
        </>
      )}
      {k === 1 && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.3 1.3M16.7 16.7 18 18M6 18l1.3-1.3M16.7 7.3 18 6" />
        </>
      )}
      {k === 2 && (
        <>
          <path d="M6 16a6 6 0 0 1 12 0" />
          <path d="M3 16h18M6 20h12" />
        </>
      )}
      {k === 3 && <path d="M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9Z" />}
    </svg>
  );
}
