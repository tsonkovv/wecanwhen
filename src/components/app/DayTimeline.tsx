"use client";
import "./timeline.css";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { fmtDateLong, fmtTime, fmtWeekdayNarrow } from "@/lib/dates";
import { useProSpaces } from "@/lib/proSpaces";
import { dayTimeline, gapsTogether, timelineUnlocked, type Gap } from "@/lib/timeline";
import type { Space, State } from "@/lib/store";

/** What people meet for, with how long it takes. The length decides which gaps fit. */
const ACTIVITIES = [
  { title: "Coffee", minutes: 60 },
  { title: "Gym", minutes: 90 },
  { title: "Dinner", minutes: 120 },
  { title: "Day out", minutes: 360 },
];

/**
 * Day timeline (WCW-062): everyone's day on one track, 06:00 to 06:00, with the
 * stretches where all are free marked on top. Pick what you'd do, tap a gap, plan it.
 */
export function DayTimeline({ s, space, days, who, onPlan }: { s: State; space: Space; days: string[]; who: (id: string) => string; onPlan: (title: string, start: number, end: number) => void }) {
  const pro = useProSpaces();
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
  const plan = (g: Gap) => onPlan(act.title, g.start, Math.min(g.end, g.start + act.minutes * 60_000));

  return (
    <VStack gap={3}>
      <div className="tl-days scroll-row" role="radiogroup" aria-label="Day">
        {days.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={d === shownDay} aria-label={fmtDateLong(d)} className="tl-day" onClick={() => setDay(d)}>
            <span>{fmtWeekdayNarrow(d)}</span><strong>{Number(d.slice(8))}</strong>
          </button>
        ))}
      </div>
      <div className="tl-acts scroll-row" role="radiogroup" aria-label="What for">
        {ACTIVITIES.map((a) => (
          <button key={a.title} type="button" role="radio" aria-checked={a.title === act.title} className="tl-act" onClick={() => setAct(a)}>
            {a.title} <span>{a.minutes % 60 ? `${Math.floor(a.minutes / 60)}½ h` : `${a.minutes / 60} h`}</span>
          </button>
        ))}
      </div>

      <div className="tl" aria-hidden>
        <div className="tl-row is-together">
          <span className="tl-who">Together</span>
          <div className="tl-track">
            {gaps.map((g) => <i key={g.start} className="tl-seg is-together" style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }} />)}
          </div>
        </div>
        {tl.rows.map((r) => (
          <div key={r.memberId} className="tl-row">
            <span className="tl-who">{who(r.memberId)}</span>
            <div className="tl-track">
              {r.segs.map((g) => <i key={g.start} className={`tl-seg is-${g.state}`} style={{ insetInlineStart: pos(g.start), width: width(g.start, g.end) }} />)}
            </div>
          </div>
        ))}
        <div className="tl-row is-ticks">
          <span className="tl-who" />
          <div className="tl-track">
            {ticks.map((t) => <span key={t} className="tl-tick" style={{ insetInlineStart: pos(t) }}>{fmtTime(t)}</span>)}
          </div>
        </div>
      </div>

      {gaps.length === 0 ? (
        <Text type="supporting" color="secondary">No {act.minutes >= 120 ? `${act.minutes / 60} hours` : act.minutes === 90 ? "hour and a half" : "hour"} when everyone’s free on {fmtDateLong(shownDay)}. Try another day, or fill in the grey stretches.</Text>
      ) : (
        <VStack gap={2}>
          {gaps.map((g) => (
            <HStack key={g.start} justify="between" vAlign="center" gap={2}>
              <Text hasTabularNumbers><strong>{fmtTime(g.start)}–{fmtTime(g.end)}</strong> everyone’s free</Text>
              <span className="no-shrink"><Button variant="primary" size="md" label={`Plan ${act.title.toLowerCase()}`} onClick={() => plan(g)} /></span>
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
        <Text weight="semibold">See everyone’s day on one line</Text>
        <Text type="supporting" color="secondary" textWrap="pretty">Shifts and busy time side by side, with the hour you’re all free marked: coffee, the gym, dinner. Part of Pro for {space.name}.</Text>
        <HStack><Button variant="secondary" size="md" label="See Pro" href={`/app/pro?space=${encodeURIComponent(space.id)}`} /></HStack>
      </VStack>
    </div>
  );
}
