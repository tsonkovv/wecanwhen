"use client";
import "./timeline.css";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { pressable } from "@/lib/press";
import { fmtDateLong, fmtTimeRange, fmtTimeShort, fmtWeekdayNarrow } from "@/lib/dates";
import { TimelineTracks } from "@/components/app/TimelineTracks";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { useEntitledSpaces } from "@/lib/pro";
import { dayTimeline, gapsTogether, timelineUnlocked, whyFree, type Gap } from "@/lib/timeline";
import { slotIn } from "@/lib/plan";
import { ME, type Space, type State } from "@/lib/store";
import { formatLocale, tr, trNode, useI18n } from "@/lib/i18n";
import { msg } from "@/lib/i18n/msg";
import { spaceLabel } from "@/lib/spaceName";

/** What people meet for, with how long it takes. The length decides which gaps fit. */
const ACTIVITIES = [
  { title: msg("Coffee"), minutes: 60 },
  { title: msg("Gym"), minutes: 90 },
  { title: msg("Dinner"), minutes: 120 },
  { title: msg("Trip"), minutes: 360 },
];

/**
 * Day timeline (WCW-062): everyone's day on one track, 06:00 to 06:00, with the
 * stretches where all are free marked on top. Pick what you'd do, tap a gap, plan it.
 */
export function DayTimeline({ s, space, days, who, onPlan }: { s: State; space: Space; days: string[]; who: (id: string) => string; onPlan: (title: string, start: number, end: number, within: { start: number; end: number }) => void }) {
  useI18n();
  const pro = useEntitledSpaces();
  const [day, setDay] = useState(days[0]);
  const [act, setAct] = useState(ACTIVITIES[0]);
  const shownDay = days.includes(day) ? day : days[0];

  if (!timelineUnlocked(space.id, (id) => pro.has(id))) return <Locked space={space} />;

  const tl = dayTimeline(s, space, shownDay);
  const gaps = gapsTogether(s, space, shownDay, act.minutes * 60_000);
  const what = tr(act.title);
  const h = Math.floor(act.minutes / 60);
  const needs = act.minutes % 60 ? tr("{h}½ hours", { h }) : act.minutes === 60 ? tr("an hour") : tr("{h} hours", { h });
  const none = act.minutes >= 120 ? tr("{h} hours", { h }) : act.minutes === 90 ? tr("hour and a half") : tr("hour");
  // Why this time: the picture above is colours only, and a screen reader doesn't get it at all (WCW-252).
  const why = (g: Gap) => {
    const rows = whyFree(s, space, shownDay, g);
    const time = (r: Gap) => fmtTimeRange(r.start, r.end, true);
    const mine = rows.find((r) => r.memberId === ME);
    const others = rows.filter((r) => r !== mine).map((r) => `${who(r.memberId)} ${time(r)}`).join(", ");
    return mine && others ? tr("You’re free {time}, {others}", { time: time(mine), others }) : others;
  };
  const plan = (g: Gap) => { const at = slotIn(s, space.id, g, { exactly: act.minutes * 60_000 }); onPlan(what, at.start, at.end, g); };

  return (
    <VStack gap={3}>
      <div className="weekstrip tl-days" role="group" aria-label={tr("Day")}>
        <SlidingPill at={shownDay} />
        {days.map((d) => (
          <button key={d} type="button" className="weekday" {...pressable} aria-pressed={d === shownDay} aria-label={fmtDateLong(d)} onClick={() => setDay(d)}>
            <span className="weekday-name">{fmtWeekdayNarrow(d)}</span>
            <span className="weekday-num">{Number(d.slice(8))}</span>
          </button>
        ))}
      </div>
      {/* Switches to a picker where a name won't fit (320 px, long translations). */}
      <FitSegmented label={tr("What for")} value={act.title} onChange={(v) => setAct(ACTIVITIES.find((a) => a.title === v) ?? ACTIVITIES[0])} options={ACTIVITIES.map((a) => ({ value: a.title, label: tr(a.title) }))} />
      <Text type="supporting" color="secondary">{tr("{what} needs {time} when everyone’s free.", { what, time: needs })}</Text>

      <TimelineTracks start={tl.start} end={tl.end} gaps={gaps} rows={tl.rows.map((r) => ({ key: r.memberId, name: who(r.memberId), segs: r.segs }))} />

      {gaps.length === 0 ? (
        <Text type="supporting" color="secondary">{tr("No {time} when everyone’s free on {date}. Try another day, or fill in the grey stretches.", { time: none, date: fmtDateLong(shownDay) })}</Text>
      ) : (
        <VStack gap={2}>
          {gaps.map((g) => (
            <HStack key={g.start} justify="between" vAlign="center" gap={2} wrap="wrap" className="tl-gap">
              <VStack gap={0}>
                <Text hasTabularNumbers>{trNode("{time} everyone’s free", { time: <strong>{fmtTimeShort(g.start)}–{fmtTimeShort(g.end)}</strong> })}</Text>
                <Text type="supporting" color="secondary" hasTabularNumbers data-testid="why-free">{why(g)}</Text>
              </VStack>
              <span className="no-shrink"><Button variant="primary" size="md" label={tr("Plan {what}", { what: what.toLocaleLowerCase(formatLocale()) })} onClick={() => plan(g)} /></span>
            </HStack>
          ))}
        </VStack>
      )}
    </VStack>
  );
}

function Locked({ space }: { space: Space }) {
  return (
    <div className="tl-locked">
      <div className="tl tl-sample" aria-hidden>
        {[["tl-a", "is-busy", "is-free"], ["tl-b", "is-free", "is-busy"], ["tl-c", "is-busy", "is-free"]].map(([k, a, b]) => (
          <div key={k} className="tl-row"><span className="tl-who" /><div className="tl-track"><i className={`tl-seg ${a}`} style={{ insetInlineStart: "0%", width: k === "tl-b" ? "38%" : "55%" }} /><i className={`tl-seg ${b}`} style={{ insetInlineStart: k === "tl-b" ? "38%" : "55%", width: k === "tl-b" ? "62%" : "45%" }} /></div></div>
        ))}
      </div>
      <VStack gap={2}>
        <Text weight="semibold">{tr("See everyone’s day on one line")}</Text>
        <Text type="supporting" color="secondary" textWrap="pretty">{tr("Shifts and busy time side by side, with the hour you’re all free marked: coffee, the gym, dinner. Part of Pro for {space}.", { space: spaceLabel(space) })}</Text>
        <HStack><Button variant="secondary" size="md" label={tr("See Pro")} href={`/app/pro?space=${encodeURIComponent(space.id)}`} /></HStack>
      </VStack>
    </div>
  );
}
