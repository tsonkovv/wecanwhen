"use client";
import "./timeline.css";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { pressable } from "@/lib/press";
import { fmtDateLong, fmtTimeShort, fmtWeekdayNarrow } from "@/lib/dates";
import { SlidingPill } from "@/components/ui/SlidingPill";
import { FitSegmented } from "@/components/ui/FitSegmented";
import { useEntitledSpaces } from "@/lib/pro";
import { dayTimeline, gapsTogether, timelineUnlocked, type Gap } from "@/lib/timeline";
import type { Space, State } from "@/lib/store";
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

/** Shorter stretches keep only their colour: a name squeezed into an hour can't be read. */
const LABEL_MIN_MS = 3 * 3_600_000;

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
  const span = tl.end - tl.start;
  const pos = (t: number) => `${(((Math.min(Math.max(t, tl.start), tl.end) - tl.start) / span) * 100).toFixed(3)}%`;
  const width = (a: number, b: number) => `${(((Math.min(b, tl.end) - Math.max(a, tl.start)) / span) * 100).toFixed(3)}%`;
  const gaps = gapsTogether(s, space, shownDay, act.minutes * 60_000);
  // Hour marks every 6 hours from the track start; placed by instant, so DST days stay honest.
  const ticks = [0, 6, 12, 18].map((h) => tl.start + h * 3_600_000);
  const what = tr(act.title);
  const h = Math.floor(act.minutes / 60);
  const needs = act.minutes % 60 ? tr("{h}½ hours", { h }) : act.minutes === 60 ? tr("an hour") : tr("{h} hours", { h });
  const none = act.minutes >= 120 ? tr("{h} hours", { h }) : act.minutes === 90 ? tr("hour and a half") : tr("hour");
  const plan = (g: Gap) => onPlan(what, g.start, Math.min(g.end, g.start + act.minutes * 60_000), g);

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

      <div className="tl" aria-hidden>
        <div className="tl-row is-together">
          <span className="tl-who">{tr("Together")}</span>
          <div className="tl-track">
            {gaps.map((g) => <i key={g.start} className="tl-seg is-together" style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }} />)}
            {gaps.length === 0 && <span className="tl-empty">{tr("No time when everyone’s free")}</span>}
          </div>
        </div>
        {tl.rows.map((r) => (
          <div key={r.memberId} className="tl-row">
            <span className="tl-who">{who(r.memberId)}</span>
            <div className="tl-track">
              {r.segs.map((g) => (
                <i key={g.start} className={`tl-seg is-${g.state}`} style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }}>
                  {/* What it is (Pro groups only, WCW-D82), where the stretch is long enough to read. */}
                  {g.label && g.end - g.start >= LABEL_MIN_MS && <span className="tl-seg-label">{g.label}</span>}
                </i>
              ))}
            </div>
          </div>
        ))}
        <div className="tl-row is-ticks">
          <span className="tl-who" />
          <div className="tl-track">
            {ticks.map((t) => <span key={t} className="tl-tick" style={{ insetInlineStart: pos(t) }}>{fmtTimeShort(t)}</span>)}
          </div>
        </div>
      </div>

      {gaps.length === 0 ? (
        <Text type="supporting" color="secondary">{tr("No {time} when everyone’s free on {date}. Try another day, or fill in the grey stretches.", { time: none, date: fmtDateLong(shownDay) })}</Text>
      ) : (
        <VStack gap={2}>
          {gaps.map((g) => (
            <HStack key={g.start} justify="between" vAlign="center" gap={2}>
              <Text hasTabularNumbers>{trNode("{time} everyone’s free", { time: <strong>{fmtTimeShort(g.start)}–{fmtTimeShort(g.end)}</strong> })}</Text>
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
