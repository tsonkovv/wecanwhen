"use client";
/**
 * Timeline (WCW-066, renamed from "Today by hour" by the founder): today laid out
 * hour by hour on one strip you swipe sideways. On Today it sits under your week
 * in one "Timeline" card whose action is Paint my shifts, and the Paint screen
 * shows it too, so everything about time lives in one place. Plans on top, then each person in the space, then the stretches you
 * are all free, so a gap for coffee or the gym is plain to see and one tap plans
 * it. Faces stay pinned on the left while the hours move under them; the strip
 * opens on the current hour. Positions are real instants
 * (06:00 to 06:00, so night shifts show whole and clock-change days stay honest).
 * Seeing the others' rows is Pro (WCW-D70, same as the Find time timeline); your
 * own plans and hours are free.
 */
import "@/components/app/timeline.css";
import Link from "next/link";
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Face } from "@/components/ui/Face";
import { useMoreEdges } from "@/components/ui/useMoreEdges";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { fmtTime, fmtTimeShort, hhmmFromMs, isoFromMs } from "@/lib/dates";
import { pressable } from "@/lib/press";
import { haptic } from "@/lib/prefs";
import { useEntitledSpaces } from "@/lib/pro";
import { ME } from "@/lib/store";
import { hasMarkedTime } from "@/lib/inviteFirst";
import { gapsTogether, timelineUnlocked, todayHours, type Gap } from "@/lib/timeline";
import type { WidgetCtx } from "./Widgets";
import { ProLine } from "./ProPrompt";
import { tr, trn } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";

/** One hour on the strip, in px: about four hours fit beside the faces on a phone. */
const HOUR_PX = 72;
const HOUR_MS = 3_600_000;
/** Shortest stretch worth offering: an hour, enough for a coffee. */
const MIN_GAP_MS = HOUR_MS;
/** Height of one row (a 32px face plus breathing room); keep in step with today.css. */
const ROW = 36;

const span = (ms: number) => {
  const m = Math.round(ms / 60_000);
  const h = Math.floor(m / 60), r = m % 60;
  return h && r ? tr("{h} h {m}", { h, m: r }) : h ? tr("{h} h", { h }) : tr("{m} min", { m: r });
};

/** The timeline card. `top` (Today puts your week there) sits above the strip. */
export function TimelineCard({ s, now, today, top, quietWhenEmpty = false, proAsk = false }: Pick<WidgetCtx, "s" | "now" | "today"> & { top?: ReactNode; /** nothing on the hours: leave the empty ruler out */ quietWhenEmpty?: boolean; /** the way to Pro instead of a quiet lock */ proAsk?: boolean }) {
  const add = useAdd();
  const pro = useEntitledSpaces();
  const scroller = useRef<HTMLDivElement>(null);
  const h = todayHours(s, today, now);
  const width = ((h.end - h.start) / HOUR_MS) * HOUR_PX;
  const x = (t: number) => ((Math.min(Math.max(t, h.start), h.end) - h.start) / HOUR_MS) * HOUR_PX;
  // Pieces sit 1px in from each end, so two stretches that touch still read as two.
  const at = (a: number, b: number): CSSProperties => ({ insetInlineStart: x(a) + 1, width: Math.max(2, x(b) - x(a) - 2) });
  const nowX = now > h.start && now < h.end ? x(now) : null;
  const home = nowX === null ? 0 : Math.max(0, nowX - HOUR_PX);

  const space = h.space;
  const unlocked = !!space && timelineUnlocked(space.id, (id) => pro.has(id));
  const rows = unlocked ? h.rows : h.rows.filter((r) => r.memberId === ME);
  const group = unlocked && !!space && space.members.length > 1;
  const gaps: Gap[] = group ? gapsTogether(s, space, today, MIN_GAP_MS, now) : [];
  const ticks = Array.from({ length: Math.round((h.end - h.start) / HOUR_MS) }, (_, i) => h.start + i * HOUR_MS);
  const allMarked = rows.every((r) => r.segs.some((g) => g.state !== "unknown"));
  const planH = h.lanes * ROW - 4;
  // An empty Timeline leads with how to start; an hour ruler with nothing on it adds nothing.
  const quiet = quietWhenEmpty && h.plans.length === 0 && rows.every((r) => r.segs.every((g) => g.state === "unknown"));

  // Open on the hour before now. Instant: it's where the strip starts, not a movement. On a slow first
  // visit the page's styles come after the strip, and until they do it can't scroll: it starts there then.
  // Once for a day: the clock moves on every minute, and the strip stays where a thumb left it (WCW-251).
  const opensAt = useRef(home);
  useLayoutEffect(() => { opensAt.current = home; });
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const at = opensAt.current;
    if (at === 0) { el.scrollLeft = 0; return; }
    const started = () => { el.scrollLeft = at; return el.scrollLeft > 0; };
    if (started()) return;
    const styled = new ResizeObserver(() => { if (started()) styled.disconnect(); });
    styled.observe(el);
    return () => styled.disconnect();
  }, [h.start, quiet]);

  useMoreEdges(scroller, !quiet);

  const plan = (g: Gap) => {
    haptic("tap");
    add("event", { date: isoFromMs(g.start), spaceId: space?.id, from: hhmmFromMs(g.start), to: hhmmFromMs(Math.min(g.end, g.start + HOUR_MS)), fromOverlap: true });
  };

  const footer = gaps.length > 0 ? (
    <HStack justify="between" vAlign="center" gap={3}>
      <VStack gap={0}>
        <Text weight="semibold" hasTabularNumbers>{fmtTimeShort(gaps[0].start)}–{fmtTimeShort(gaps[0].end)}</Text>
        <Text type="supporting" color="secondary">{gaps.length > 1 ? trn(gaps.length - 1, "You’re all free, and {n} more later", "You’re all free, and {n} more later") : tr("You’re all free")}</Text>
      </VStack>
      <span className="no-shrink"><Button variant="primary" size="md" label={tr("Plan it")} icon={<Icon icon={glyph("plus")} />} onClick={() => plan(gaps[0])} /></span>
    </HStack>
  ) : group ? (
    <Text type="supporting" color="secondary" textWrap="pretty">
      {allMarked ? tr("No free hour left today that you all share.") : tr("Once everyone marks today, the hours you share light up here.")}
    </Text>
  ) : space && space.members.length > 1 && !unlocked && hasMarkedTime(s.availability, ME) ? (
    <ProLine spaceId={space.id} isAsk={proAsk}>{tr("See everyone in {space} on the timeline, and when you’re all free.", { space: spaceLabel(space) })}</ProLine>
  ) : null;

  return (
      <Card padding={0}>
        {top && <VStack gap={0} className="hrs-top">{top}</VStack>}
        {!quiet && <div className="hrs">
          {/* Faces and icons stay put; only the hours move. */}
          <div className="hrs-faces" aria-hidden>
            <span className="hrs-face is-tick" />
            {h.plans.length > 0 && <span className="hrs-face" style={{ height: planH }}><Tile hue="blue" size="sm"><Icon icon={glyph("calendar")} /></Tile></span>}
            {rows.map((r) => <span key={r.memberId} className="hrs-face"><Face s={s} id={r.memberId} size={32} tooltip={false} /></span>)}
            {group && <span className="hrs-face"><Tile hue="green" size="sm"><Icon icon={glyph("users")} /></Tile></span>}
          </div>

          <div ref={scroller} className="hrs-scroll" role="region" aria-label={tr("Timeline: today, hour by hour. Swipe sideways for earlier and later.")} tabIndex={0}>
            <div className="hrs-grid" style={{ width }}>
              <div className="hrs-lane is-tick" aria-hidden>
                {/* An hour label right under the Now flag steps aside for it. */}
                {ticks.filter((t) => nowX === null || Math.abs(x(t) - nowX) > 44).map((t) => <span key={t} className="hrs-tick" style={{ insetInlineStart: x(t) }}>{fmtTimeShort(t)}</span>)}
              </div>

              {h.plans.length > 0 && (
                <div className="hrs-lane" style={{ height: planH }}>
                  {h.plans.map((p) => (
                    <Link
                      key={p.id}
                      href={`/app/calendar?date=${isoFromMs(p.start)}`}
                      className="hrs-plan"
                      {...pressable}
                      style={{ ...at(p.start, p.end), top: p.lane * ROW }}
                      aria-label={tr("{title}, {from} to {to}", { title: p.title, from: fmtTime(p.start), to: fmtTime(p.end) })}
                    >
                      <span className="hrs-plan-title">{p.title}</span>
                      {x(p.end) - x(p.start) >= 2 * HOUR_PX && <span className="hrs-plan-time">{fmtTimeShort(p.start)}</span>}
                    </Link>
                  ))}
                </div>
              )}

              {rows.map((r) => (
                <div key={r.memberId} className="hrs-lane" data-who={r.memberId === ME ? "you" : undefined}>
                  {r.segs.filter((g) => g.state !== "unknown").map((g) => (
                    <i key={g.start} className={`hrs-seg tl-seg is-${g.state}`} style={at(g.start, g.end)} />
                  ))}
                </div>
              ))}

              {group && (
                <div className="hrs-lane is-together">
                  {gaps.map((g) => (
                    <button
                      key={g.start}
                      type="button"
                      className="hrs-gap"
                      {...pressable}
                      style={at(g.start, g.end)}
                      onClick={() => plan(g)}
                      aria-label={tr("Everyone’s free {from} to {to}. Plan something", { from: fmtTime(g.start), to: fmtTime(g.end) })}
                    >
                      <Icon icon={glyph("plus")} size="sm" />
                      <span>{span(g.end - g.start)}</span>
                    </button>
                  ))}
                </div>
              )}

              {nowX !== null && <span className="hrs-now" style={{ insetInlineStart: nowX }} aria-hidden><span className="hrs-now-label">{tr("Now")}</span></span>}
            </div>
          </div>
        </div>}
        {(footer || h.allDay.length > 0) && (
          <VStack gap={3} className="hrs-foot">
            <Divider />
            {h.allDay.length > 0 && <Text type="supporting" color="secondary">{tr("All day")}: {h.allDay.join(", ")}</Text>}
            {footer}
          </VStack>
        )}
      </Card>
  );
}
