"use client";
/**
 * Roadmap 2026-12-20 Batch A on Today:
 * - Countdown (A3): "Next evening together, in 2 days, 19:00–23:00", one row, from the
 *   next shared plan or the next time everyone has marked free, whichever is first.
 * - RescuePrompt (A2): a plan someone's shift now runs into, with the new best bet and
 *   one tap to move it. Nothing changes until Move is tapped; Keep hides it for that time.
 */
import { useEffect } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Fold } from "@/components/ui/Fold";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { fmtDayShort, fmtDayTime, fmtTime, fmtTimeRange, isoFromMs, isPastNight, stampParts } from "@/lib/dates";
import { nextQuarter, planIn } from "@/lib/plan";
import type { Part, Together } from "@/lib/countdown";
import { noteDaily } from "@/lib/funnel";
import { haptic } from "@/lib/prefs";
import { byShift, clashes, type Clash } from "@/lib/rescue";
import { noteClash, useSeen } from "@/lib/clashSeen";
import { changePlan } from "@/lib/savePlan";
import { useStamps } from "@/lib/stamps";
import { countStep } from "@/lib/togetherCount";
import { actions, getState, type Space, type State } from "@/lib/store";
import { busyText } from "@/components/app/add/BookedNote";
import { sharePlan } from "@/components/app/SharePlanButton";
import { spaceLabel } from "@/lib/spaceName";
import { msg, tr } from "@/lib/i18n";

const NEXT_LABEL: Record<Part, string> = {
  morning: msg("Next morning together"),
  afternoon: msg("Next afternoon together"),
  evening: msg("Next evening together"),
  night: msg("Next night together"),
};

import { untilWords } from "@/lib/untilWords";
export { untilWords };

/** A day as a leaf off the calendar: "Fri" over "25". What it says is in the card's own name too. */
function Leaf({ at }: { at: number }) {
  const { weekday, day } = stampParts(at);
  return <span className="next-leaf" aria-hidden><span>{weekday}</span><strong>{day}</strong></span>;
}

/**
 * When you're next together, in one row (2026-12-24, Plamen: the Timeline under it already draws
 * the hours). The row leads to the rest of it; its button plans that very time.
 */
export function NextRow({ at, label, when, time, space, href, more, onPlan }: {
  at: number; label: string; /** the big words: "Tomorrow", or the plan's name */ when: string; time?: string;
  space: Space; href: string; /** where the row leads, for a screen reader */ more: string; onPlan?: () => void;
}) {
  const name = spaceLabel(space);
  return (
    <ClickableCard label={`${label}: ${[when, time, name].filter(Boolean).join(", ")}. ${more}`} href={href} variant="green" padding={3} elevation="low" className="next-row" data-testid="countdown">
      <HStack gap={3} vAlign="center">
        <Leaf at={at} />
        <VStack gap={0} className="next-words">
          <HStack gap={2} hAlign="between" vAlign="center">
            <Text type="supporting" color="secondary">{label}</Text>
            <span className="next-space"><span className={`swatch-dot next-dot hue-${hueFor(space.kind)}`} aria-hidden /><Text type="supporting" color="secondary" maxLines={1}>{name}</Text></span>
          </HStack>
          {/* The button goes under the hours where both don't fit, it never lies on them (WCW-253). */}
          <HStack gap={3} hAlign="between" vAlign="center" wrap={onPlan ? "wrap" : undefined}>
            <span className="next-when"><Heading level={2} className="next-big">{when}</Heading>{time && <Text hasTabularNumbers>{time}</Text>}</span>
            {onPlan
              ? <Button variant="primary" label={tr("Plan it")} icon={<Icon icon={glyph("plus")} />} onClick={onPlan} className="next-go" />
              : <Icon icon={glyph("arrowRight")} className="today-findtime-go" />}
          </HStack>
        </VStack>
      </HStack>
    </ClickableCard>
  );
}

/** The countdown card, to what `nextTogether` found. */
export function Countdown({ s, t, now }: { s: State; t: Together; now: number }) {
  const add = useAdd();
  const day = isoFromMs(now);
  useEffect(() => {
    if (t.kind === "free") noteDaily("overlap_shown", day);
  }, [t.kind, day]);
  if (t.kind === "plan") {
    const hours = t.event.allDay ? tr("All day") : fmtTimeRange(t.start, t.end);
    return <NextRow at={t.start} label={tr("Next plan together")} when={t.event.title} time={`${untilWords(t.start, now)} · ${hours}`} space={t.space} href={`/app/calendar?date=${isoFromMs(t.start)}`} more={tr("Open plan")} />;
  }
  const start = Math.max(t.start, nextQuarter(now));
  // A free weekend: "until 6:00" would be tomorrow morning (WCW-252).
  const isLong = isPastNight(Math.max(t.start, now), t.end);
  return (
    <NextRow
      at={start}
      label={t.now ? tr("Free together now") : tr(NEXT_LABEL[t.part])}
      when={t.now ? tr("Until {time}", { time: isLong ? fmtDayTime(t.end, now) : fmtTime(t.end) }) : untilWords(t.start, now)}
      time={t.now ? undefined : isLong ? `${fmtDayTime(t.start, t.start)} – ${fmtDayTime(t.end, t.start)}` : fmtTimeRange(t.start, t.end)}
      space={t.space}
      href="/app/find-time"
      more={tr("All free times")}
      onPlan={() => add("event", planIn(s, t.space.id, { start, end: t.end }))}
    />
  );
}

/**
 * "Dinner clashes with a shift now. Thu 24 Dec, 18:00. Busy: Sam 12:00–20:00. New best bet: Thu 24 Dec, 20:00."
 * On Today, at the top of Find time and under the days on Paint, where the shift was just added.
 */
export function RescuePrompt(props: { s: State; now: number; /** On Find time itself: no button that leads there. */ onFindTime?: boolean }) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ s, now, onFindTime }: { s: State; now: number; onFindTime?: boolean }) {
  const undoToast = useUndoToast();
  const seen = useSeen();
  const stamps = useStamps();
  const c: Clash | undefined = clashes(s, now, seen)[0];
  if (!c) return null;
  // The line breaks between the day and the hour, never inside the date.
  const at = (ms: number) => [fmtDayShort(ms), fmtTime(ms)].map((x) => x.replace(/ /g, "\u00a0")).join(", ");
  // The card speaks of every space (WCW-252): which one is said when it isn't the one on show.
  const isElsewhere = c.space.id !== s.activeSpaceId && s.spaces.filter((x) => x.kind !== "personal").length > 1;
  const when = at(c.event.start) + (isElsewhere ? ` · ${spaceLabel(c.space)}` : "");
  const keep = () => { noteClash(c.event); haptic("soft"); };
  const move = () => {
    if (!c.bestBet) return;
    const after = { ...c.event, ...c.bestBet };
    const { undo } = changePlan(c.event, after);
    countStep("plan_rescued");
    haptic("success");
    // The others said yes to the old time: "Share" is how they hear of the new one.
    undoToast(tr("Moved “{plan}” to {when}", { plan: after.title, when: at(after.start) }), undo, { label: tr("Share"), said: tr("Share the plan"), onClick: () => { const now = getState().events.find((e) => e.id === after.id); if (now) void sharePlan(now); } });
  };
  return (
    <Card padding={4} elevation="low" data-testid="rescue-prompt">
      <HStack gap={3} vAlign="start">
        <Tile hue={hueFor(c.space.kind)}><Icon icon={glyph("repeat")} /></Tile>
        <StackItem size="fill">
          <VStack gap={3}>
            <VStack gap={1}>
              <Text weight="semibold" textWrap="pretty">{byShift(s, c, stamps) ? tr("“{plan}” clashes with a shift now", { plan: c.event.title }) : tr("“{plan}” is in busy time now", { plan: c.event.title })}</Text>
              <Text type="supporting" color="secondary" textWrap="pretty">
                {tr("{when}. Busy: {who}.", { when, who: busyText(s, c.busy) })}{" "}
                {c.bestBet ? tr("New best bet: {when}.", { when: at(c.bestBet.start) }) : tr("No similar time is free for everyone in the next two weeks.")}
              </Text>
            </VStack>
            <HStack gap={2} wrap="wrap">
              {c.bestBet
                ? <Button variant="primary" label={tr("Move it")} icon={<Icon icon={glyph("calendarCheck")} />} onClick={move} />
                : !onFindTime && <Button variant="primary" label={tr("Find time")} href={`/app/find-time?from=${isoFromMs(c.event.start)}`} onClick={() => actions.setActiveSpace(c.space.id)} />}
              <Button variant="secondary" label={tr("Keep as is")} onClick={keep} />
            </HStack>
          </VStack>
        </StackItem>
      </HStack>
    </Card>
  );
}
