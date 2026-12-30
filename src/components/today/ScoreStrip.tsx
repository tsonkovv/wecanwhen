"use client";
/**
 * The week in one row (WCW-261): its number, seven days filling up with a dot for every thing ticked off, a ring round a day a
 * plan happened, and under them how many weeks in a row. It only ever says what is there: no 0, no goal, nothing missed.
 * The number climbs from what this phone saw last, once it is in view. A tap opens the rest (WeekSheet.tsx).
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { metaLine } from "@/components/ui/MetaLine";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { fmtWeekdayNarrow } from "@/lib/dates";
import type { Streak } from "@/lib/domain/kept";
import type { DayPoints } from "@/lib/domain/score";
import { tr, trn } from "@/lib/i18n";
import { pressable } from "@/lib/press";
import { noteScore, seenScore, type Week } from "@/lib/weekTogether";

/** As many dots as a day has room for; the number counts on. */
const DOTS = 10;

/** "6 weeks in a row", the same words wherever the run stands; from the second week on. */
export const runWords = (run: Streak) => (run.weeks >= 2 ? trn(run.weeks, "{n} week in a row", "{n} weeks in a row") : "");
/** The words under the number, without it. */
export const pointWords = (n: number, spaces: number) => spaces > 1
  ? trn(n, "point together this week, in all your spaces", "points together this week, in all your spaces")
  : trn(n, "point together this week", "points together this week");

function Day({ d, today }: { d: DayPoints; today: string }) {
  const [first] = useState(d.ticks);
  // Past the last dot the whole day answers a tick, once.
  const full = d.ticks > DOTS && d.ticks !== first ? d.ticks : 0;
  return (
    <span className="score-day" data-now={d.day === today || undefined} data-ahead={d.day > today || undefined}>
      <span key={full} className="score-dots" data-full={full ? "" : undefined}>{Array.from({ length: Math.min(d.ticks, DOTS) }, (_, i) => <i key={i} />)}</span>
      <span className="score-letter" data-together={d.together || undefined}>{fmtWeekdayNarrow(d.day)}</span>
    </span>
  );
}
export const ScoreDays = ({ days, today }: { days: DayPoints[]; today: string }) => <span className="score-days" aria-hidden>{days.map((d) => <Day key={d.day} d={d} today={today} />)}</span>;

/** `where`: the space in view, or "all". `isStarting`: there is something to tick and nothing has ever counted. */
export function ScoreStrip({ week, where, today, spaces, isStarting, onOpen }: { week: Week; where: string; today: string; spaces: number; isStarting: boolean; onOpen: () => void }) {
  const { score, run, isPaused } = week, total = score.total;
  const box = useRef<HTMLButtonElement>(null);
  const [from] = useState(() => seenScore(where, today) || total);
  const [isSeen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  // Clear of the tab bar: what climbs behind it, nobody sees.
  useEffect(() => {
    const el = box.current;
    if (!el || isSeen) return;
    const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) { eye.disconnect(); setSeen(true); } }, { threshold: 0.6, rootMargin: "0px 0px -90px 0px" });
    eye.observe(el);
    return () => eye.disconnect();
  }, [isSeen]);
  useEffect(() => { if (isSeen && !isPaused) noteScore(where, today, total); }, [isSeen, isPaused, where, today, total]);

  const head = isPaused ? tr("This week is paused") : isStarting ? "" : total ? "" : tr("A new week");
  const words = isPaused ? tr("Your weeks in a row wait for you.") : isStarting ? tr("Tick things off together and your week fills up.")
    : [total ? pointWords(total, spaces) : "", runWords(run)].filter(Boolean).join(" · ");
  const label = [head || (!isStarting && `${total} ${pointWords(total, spaces)}`), isStarting || isPaused ? words : runWords(run), tr("Open your week together")].filter(Boolean).join(". ");
  return (
    <button ref={box} type="button" className="score" aria-label={label} data-live={isSeen || undefined} data-testid="score" onClick={onOpen} {...pressable}>
      {!isStarting && (
        <span className="score-top">
          {head ? <span className="score-head">{head}</span> : <span className="score-n"><RollingNumber value={String(isSeen ? total : Math.min(from, total))} /></span>}
          {!isPaused && <ScoreDays days={score.days} today={today} />}
        </span>
      )}
      <span className="score-foot">
        <span className="score-words">{metaLine(words)}</span>
        <Icon icon="chevronRight" color="secondary" />
      </span>
    </button>
  );
}
