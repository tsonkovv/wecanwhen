import type { CSSProperties } from "react";
import { GUIDE_WORDS, type GuideLang } from "@/lib/guides";
import { AWAKE, clock, sharedOn, type Bar, type Day } from "@/lib/guides/week";

/*
 * A week of two fictional people, hour by hour: what each does, and in lime the hours both are
 * free (worked out in week.ts). Seven columns on every screen; a day's left half is the first
 * person, the right half the second, and shared time spans both.
 */
const TOP = 6; // the picture starts at 6:00
const HOURS = [6, 9, 12, 15, 18, 21, 24];
const at = (from: number, to: number): CSSProperties => ({ top: `${((Math.max(from, TOP) - TOP) / (24 - TOP)) * 100}%`, height: `${((to - Math.max(from, TOP)) / (24 - TOP)) * 100}%` });
const seen = (b: Bar) => b.to > TOP;

/** "17:30 to 18:15, both free", "all day, both free, one tired" */
export function sharedWords(d: Day, lang: GuideLang): string {
  const w = GUIDE_WORDS[lang];
  const spans = sharedOn(d);
  if (!spans.length) return w.none;
  const when = spans.map((s) => (s.from === AWAKE.from && s.to === AWAKE.to ? w.allDay : `${clock(s.from)} ${w.to} ${clock(s.to)}`)).join(", ");
  return `${when}, ${(d.slow ? w.slow : w.both).toLowerCase()}`;
}

export function WeekPicture({ week, lang, label }: { week: Day[]; lang: GuideLang; label?: string }) {
  const w = GUIDE_WORDS[lang];
  return (
    <div className="gd-week">
      {label && <p className="gd-week-name">{label}</p>}
      <div className="gd-grid" aria-hidden="true">
        <div className="gd-hours">{HOURS.map((h) => <span key={h} style={{ top: `${((h - TOP) / (24 - TOP)) * 100}%` }}>{h}</span>)}</div>
        {week.map((d, i) => (
          <div key={w.days[i]} className="gd-day">
            <b>{w.days[i]}</b>
            <div className="gd-lanes">
              {[d.a, d.b].map((bars, who) => (
                <div key={who} className="gd-lane">
                  {bars.filter(seen).map((b) => <i key={`${b.kind}${b.from}`} data-kind={b.kind} style={at(b.from, b.to)} />)}
                </div>
              ))}
              {sharedOn(d).map((s) => <i key={s.from} data-both="" data-slow={d.slow || undefined} style={at(s.from, s.to)} />)}
            </div>
          </div>
        ))}
      </div>
      <ul className="sr-only">
        {week.map((d, i) => <li key={w.days[i]}>{`${w.days[i]}: ${sharedWords(d, lang)}`}</li>)}
      </ul>
    </div>
  );
}

/** What the colours mean; only the ones the picture uses. */
export function WeekKey({ weeks, lang }: { weeks: Day[][]; lang: GuideLang }) {
  const w = GUIDE_WORDS[lang];
  const slow = weeks.flat().some((d) => d.slow && sharedOn(d).length > 0);
  const used = new Set(weeks.flat().flatMap((d) => [...d.a, ...d.b]).filter(seen).map((b) => b.kind));
  return (
    <p className="gd-key" aria-hidden="true">
      {(["night", "asleep", "work"] as const).filter((k) => used.has(k)).map((k) => <span key={k}><i data-kind={k} />{w[k]}</span>)}
      <span><i data-both="" />{w.both}</span>
      {slow && <span><i data-both="" data-slow="" />{w.slow}</span>}
    </p>
  );
}
