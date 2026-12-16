"use client";
import { DAYS } from "@/lib/domain/together";
import { dayDate, dayMonth, weekdayLong, weekdayShort } from "@/lib/together";
import { msg, tr, trc } from "@/lib/i18n";

const PART_LABEL = [msg("Morning"), msg("Afternoon"), msg("Evening"), msg("Night")];
// matches PART_HOURS in the domain module
const PART_HINT = ["6–12", "12–18", "18–24", "0–6"];
/** Column names short enough for a 320 px phone (review 2026-12-16: "PopołudnieWieczór" ran together). */
const partShort = () => [trc("part of day, short", "Morn."), trc("part of day, short", "Aft."), trc("part of day, short", "Eve."), trc("part of day, short", "Night")];

/**
 * The week as 7 rows (days) × 4 parts. Editable: each block is a toggle, a day
 * name toggles the whole day, a part name toggles that part all week.
 * Read-only (result): shared blocks in lime, blocks some people have free show "2/3".
 */
export function WeekGrid({
  week,
  free,
  onChange,
  counts,
  total,
  reveal,
}: {
  week: string;
  /** editable mode: this person's blocks */
  free?: boolean[];
  onChange?: (next: boolean[]) => void;
  /** result mode: how many people are free per block */
  counts?: number[];
  total?: number;
  reveal?: boolean;
}) {
  const editable = !!(free && onChange);
  const set = (blocks: number[], on: boolean) => {
    if (!free || !onChange) return;
    const next = free.slice();
    blocks.forEach((i) => (next[i] = on));
    onChange(next);
  };
  const toggleAll = (blocks: number[]) => set(blocks, !blocks.every((i) => free?.[i]));
  let revealIndex = 0;
  return (
    <div className={`ft-grid${reveal ? " ft-reveal" : ""}`} role={editable ? "group" : "table"} aria-label={editable ? tr("Your free time this week") : tr("Shared free time this week")}>
      <div className="ft-row ft-head" role={editable ? undefined : "row"}>
        <span role={editable ? undefined : "columnheader"} />
        {PART_LABEL.map((label, k) =>
          editable ? (
            <button key={label} type="button" className="ft-colhead" onClick={() => toggleAll(Array.from({ length: DAYS }, (_, d) => d * 4 + k))} aria-label={tr("{part} every day", { part: tr(label) })}>
              <PartName label={label} k={k} />
              <small>{PART_HINT[k]}</small>
            </button>
          ) : (
            <span key={label} className="ft-colhead" role="columnheader">
              <PartName label={label} k={k} />
              <small>{PART_HINT[k]}</small>
            </span>
          ),
        )}
      </div>
      {Array.from({ length: DAYS }, (_, d) => {
        const date = dayDate(week, d);
        const blocks = [0, 1, 2, 3].map((k) => d * 4 + k);
        return (
          <div key={date} className="ft-row" role={editable ? undefined : "row"}>
            {editable ? (
              <button type="button" className="ft-day" onClick={() => toggleAll(blocks)} aria-label={tr("All of {day}", { day: weekdayLong(date) })}>
                <b>{weekdayShort(date)}</b>
                <small>{dayMonth(date)}</small>
              </button>
            ) : (
              <span className="ft-day" role="rowheader">
                <b>{weekdayShort(date)}</b>
                <small>{dayMonth(date)}</small>
              </span>
            )}
            {blocks.map((i, k) => {
              const label = `${weekdayLong(date)}, ${tr(PART_LABEL[k])}`;
              if (editable) {
                const on = !!free![i];
                return (
                  <button key={i} type="button" className="ft-cell" aria-pressed={on} aria-label={`${label}: ${on ? tr("free") : tr("not free")}`} onClick={() => set([i], !on)}>
                    {on && <Check />}
                  </button>
                );
              }
              const n = counts?.[i] ?? 0;
              const all = !!total && n === total;
              const style = all ? ({ "--i": revealIndex++ } as React.CSSProperties) : undefined;
              return (
                <span key={i} role="cell" className={`ft-cell${all ? " is-shared" : n > 0 ? " is-some" : ""}`} style={style} aria-label={`${label}: ${all ? tr("everyone free") : n > 0 ? tr("{n} of {total} free", { n, total: total ?? 0 }) : tr("nobody free")}`}>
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
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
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
