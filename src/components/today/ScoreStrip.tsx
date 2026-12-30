"use client";
/**
 * The week in one row (WCW-261): its number, seven days filling up with a dot for every thing ticked off, a ring round a day a
 * plan happened, and under them how many weeks in a row. It only ever says what is there: no 0, no goal, nothing missed.
 * The number climbs from what this phone saw last, once it is in view. A tap opens the rest (WeekSheet.tsx).
 * It is as tall before the first tick as after it: the rows under it stay where the thumb is (as in src/lib/ticking.ts).
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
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

/** Before anything counted. The first day of a week is a new one; on a Sunday evening it isn't any more. */
export const emptyWeek = (days: DayPoints[], today: string) => (today === days[0].day ? tr("A new week") : tr("This week"));
/** Only somebody who has weeks in a row is told that they wait. */
export const pausedWords = (run: Streak) => (run.weeks ? tr("Your weeks in a row wait for you.") : tr("Every Monday starts a new week."));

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

  const invite = tr("Tick things off together and your week fills up.");
  const head = isPaused ? tr("This week is paused") : total ? "" : emptyWeek(score.days, today);
  const counted = (n: number) => [pointWords(n, spaces), runWords(run)].filter(Boolean).join(" · ");
  const words = isPaused ? pausedWords(run) : isStarting ? invite : total ? counted(total) : runWords(run);
  // What may stand here after the next ticks, in every form the word "points" takes, or once one is taken back: its lines are kept free already.
  const [began] = useState(isStarting);
  const next = isPaused ? [] : [...new Set([...(began ? [invite] : []), ...[1, 2, 5].map(counted)])].filter((x) => x !== words);
  const label = [head || `${total} ${pointWords(total, spaces)}`, isStarting || isPaused ? words : runWords(run), tr("Open your week together")].filter(Boolean).map((x) => x.replace(/\.$/, "")).join(". ");
  return (
    <button ref={box} type="button" className="score" aria-label={label} data-live={isSeen || undefined} data-testid="score" onClick={onOpen} {...pressable}>
      <span className="score-top">
        {head ? <span className="score-head">{head}</span> : <span className="score-n"><RollingNumber value={String(isSeen ? total : Math.min(from, total))} /></span>}
        {!isPaused && <ScoreDays days={score.days} today={today} />}
      </span>
      <span className="score-foot">
        <span className="score-words">
          <span>{metaLine(words)}</span>
          {next.map((x) => <span key={x} className="score-room" aria-hidden>{metaLine(x)}</span>)}
        </span>
        <Icon icon="chevronRight" color="secondary" />
      </span>
    </button>
  );
}

/** With the score hidden: no number and no days, but the way to the rest stays, in one quiet row. */
export function WeekRow({ week: { run, isPaused }, onOpen }: { week: Week; onOpen: () => void }) {
  const words = isPaused ? tr("This week is paused") : runWords(run), open = tr("Open your week together");
  return (
    <button type="button" className="score is-quiet" aria-label={words ? `${words}. ${open}` : open} data-testid="week-row" onClick={onOpen} {...pressable}>
      <span className="score-foot">
        <Text weight="medium">{words || tr("Your week together")}</Text>
        <Icon icon="chevronRight" color="secondary" />
      </span>
    </button>
  );
}
