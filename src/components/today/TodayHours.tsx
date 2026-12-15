"use client";
/**
 * Today by hour (WCW-066): today laid out hour by hour on one strip you swipe
 * sideways. Plans on top, then each person in the space with their free and busy
 * time, then the hours you're all free, so a gap for coffee or the gym is plain
 * to see and one tap plans it. The strip opens at the current hour. Positions are
 * real instants (06:00 to 06:00, so night shifts show whole and clock-change days
 * stay honest). Seeing the others' rows is Pro (WCW-D70, same as the Find time
 * timeline); your own plans and hours are free.
 */
import "@/components/app/timeline.css";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { SectionHeader } from "@/components/ui/kit";
import { fmtTime, fmtTimeShort, hhmmFromMs, isoFromMs } from "@/lib/dates";
import { haptic } from "@/lib/prefs";
import { useEntitledSpaces } from "@/lib/proTrial";
import { ME } from "@/lib/store";
import { gapsTogether, timelineUnlocked, todayHours, type Gap } from "@/lib/timeline";
import type { WidgetCtx } from "./Widgets";

/** Width of one hour on the strip, in px: about five hours fit a phone screen. */
const HOUR_PX = 64;
const HOUR_MS = 3_600_000;
/** Shortest stretch worth offering: an hour, enough for a coffee. */
const MIN_GAP_MS = HOUR_MS;
/** Side padding of the strip; matches .hrs-grid in today.css. */
const PAD = 16;

export function TodayHours({ s, now, today }: WidgetCtx) {
  const add = useAdd();
  const pro = useEntitledSpaces();
  const scroller = useRef<HTMLDivElement>(null);
  const h = todayHours(s, today, now);
  const width = ((h.end - h.start) / HOUR_MS) * HOUR_PX;
  const x = (t: number) => ((Math.min(Math.max(t, h.start), h.end) - h.start) / HOUR_MS) * HOUR_PX;
  const w = (a: number, b: number) => Math.max(0, x(b) - x(a));
  const nowX = now > h.start && now < h.end ? x(now) : null;

  // Open on the hour before now (instant: it's where the strip starts, not a movement).
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && nowX !== null) el.scrollLeft = Math.max(0, nowX - HOUR_PX);
  }, [nowX]);

  const space = h.space;
  const unlocked = !!space && timelineUnlocked(space.id, (id) => pro.has(id));
  const rows = unlocked ? h.rows : h.rows.filter((r) => r.memberId === ME);
  const gaps: Gap[] = unlocked && space ? gapsTogether(s, space, today, MIN_GAP_MS, now) : [];
  const who = (id: string) => (id === ME ? "You" : space?.members.find((m) => m.id === id)?.name ?? "");
  const ticks = Array.from({ length: Math.round((h.end - h.start) / HOUR_MS) }, (_, i) => h.start + i * HOUR_MS);
  const allMarked = rows.every((r) => r.segs.some((g) => g.state !== "unknown"));

  const plan = (g: Gap) => {
    haptic("tap");
    const end = Math.min(g.end, g.start + HOUR_MS);
    add("event", { date: isoFromMs(g.start), spaceId: space?.id, from: hhmmFromMs(g.start), to: hhmmFromMs(end) });
  };

  return (
    <VStack gap={3} as="section" aria-labelledby="hours-h">
      <SectionHeader id="hours-h" title="Today by hour" />
      <Card padding={0}>
        <div ref={scroller} className="hrs" role="region" aria-label="Today, hour by hour. Swipe sideways for earlier and later." tabIndex={0}>
          <div className="hrs-grid" style={{ width }}>
            <div className="hrs-ticks" aria-hidden>
              {ticks.map((t) => <span key={t} className="hrs-tick" style={{ insetInlineStart: x(t) }}>{fmtTimeShort(t)}</span>)}
            </div>

            <div className="hrs-row">
              <span className="hrs-who">Plans</span>
              <div className="hrs-track hrs-plans" style={{ height: h.lanes * 34 - 4 }}>
                {h.plans.length === 0 && <span className="hrs-empty">Nothing planned today</span>}
                {h.plans.map((p) => (
                  <Link
                    key={p.id}
                    href={`/app/calendar?date=${isoFromMs(p.start)}`}
                    className="hrs-plan"
                    style={{ insetInlineStart: x(p.start), width: w(p.start, p.end), top: p.lane * 34 }}
                    aria-label={`${p.title}, ${fmtTime(p.start)} to ${fmtTime(p.end)}`}
                  >
                    {p.title}
                  </Link>
                ))}
              </div>
            </div>

            {rows.map((r) => (
              <div key={r.memberId} className="hrs-row">
                <span className="hrs-who">{who(r.memberId)}</span>
                <div className="tl-track hrs-track" aria-hidden>
                  {r.segs.map((g) => <i key={g.start} className={`tl-seg is-${g.state}`} style={{ insetInlineStart: x(g.start), width: w(g.start, g.end) }} />)}
                </div>
              </div>
            ))}

            {unlocked && (
              <div className="hrs-row">
                <span className="hrs-who is-together">All free</span>
                <div className="hrs-track hrs-together">
                  {gaps.map((g) => (
                    <button
                      key={g.start}
                      type="button"
                      className="hrs-gap"
                      style={{ insetInlineStart: x(g.start), width: w(g.start, g.end) }}
                      onClick={() => plan(g)}
                      aria-label={`Everyone’s free ${fmtTime(g.start)} to ${fmtTime(g.end)}. Plan something`}
                    >
                      Plan
                    </button>
                  ))}
                </div>
              </div>
            )}

            {nowX !== null && <span className="hrs-now" style={{ insetInlineStart: nowX + PAD }} aria-hidden />}
          </div>
        </div>
      </Card>

      {h.allDay.length > 0 && <Text type="supporting" color="secondary">All day: {h.allDay.join(", ")}</Text>}
      {unlocked && gaps.length > 0 ? (
        <HStack justify="between" vAlign="center" gap={2}>
          <Text hasTabularNumbers><strong>{fmtTimeShort(gaps[0].start)}–{fmtTimeShort(gaps[0].end)}</strong> you’re all free</Text>
          <span className="no-shrink"><Button variant="primary" size="md" label="Plan it" onClick={() => plan(gaps[0])} /></span>
        </HStack>
      ) : unlocked && space && space.members.length > 1 ? (
        <Text type="supporting" color="secondary" textWrap="pretty">
          {allMarked ? "No hour left today when you’re all free." : "Once everyone marks today, the hours you share show up here."}
        </Text>
      ) : space && !unlocked ? (
        <HStack justify="between" vAlign="center" gap={2}>
          <Text type="supporting" color="secondary" textWrap="pretty">See everyone in {space.name} hour by hour, and the hour you’re all free.</Text>
          <span className="no-shrink"><Button variant="secondary" size="md" label="See Pro" href={`/app/pro?space=${encodeURIComponent(space.id)}`} /></span>
        </HStack>
      ) : null}
    </VStack>
  );
}
