"use client";
/**
 * Roadmap 2026-12-20 Batch A on Today:
 * - Countdown (A3): "Next evening together, in 2 days, 19:00–23:00", one row, from the
 *   next shared plan or the next time everyone has marked free, whichever is first.
 * - RescuePrompt (A2): a plan someone's shift now runs into, with the new best bet and
 *   one tap to move it. Nothing changes until Move is tapped; Keep hides it for that time.
 */
import { useEffect, useState } from "react";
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
import { fmtDayShort, fmtTime, fmtTimeRange, hhmmFromMs, isoFromMs, stampParts } from "@/lib/dates";
import type { Part, Together } from "@/lib/countdown";
import { noteDaily } from "@/lib/funnel";
import { haptic } from "@/lib/prefs";
import { clashes, clashKey, type Clash } from "@/lib/rescue";
import { countStep } from "@/lib/togetherCount";
import { actions, memberName, ME, type Space, type State } from "@/lib/store";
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
export function Countdown({ t, now }: { t: Together; now: number }) {
  const add = useAdd();
  const day = isoFromMs(now);
  useEffect(() => {
    if (t.kind === "free") noteDaily("overlap_shown", day);
  }, [t.kind, day]);
  if (t.kind === "plan") {
    const hours = t.event.allDay ? tr("All day") : fmtTimeRange(t.start, t.end);
    return <NextRow at={t.start} label={tr("Next plan together")} when={t.event.title} time={`${untilWords(t.start, now)} · ${hours}`} space={t.space} href={`/app/calendar?date=${isoFromMs(t.start)}`} more={tr("Open plan")} />;
  }
  const start = Math.max(t.start, now);
  return (
    <NextRow
      at={start}
      label={t.now ? tr("Free together now") : tr(NEXT_LABEL[t.part])}
      when={t.now ? tr("Until {time}", { time: fmtTime(t.end) }) : untilWords(t.start, now)}
      time={t.now ? undefined : fmtTimeRange(t.start, t.end)}
      space={t.space}
      href="/app/find-time"
      more={tr("All free times")}
      onPlan={() => add("event", { date: isoFromMs(start), spaceId: t.space.id, from: hhmmFromMs(start), to: hhmmFromMs(Math.min(t.end, start + 2 * 3_600_000)), fromOverlap: true })}
    />
  );
}

const SEEN_KEY = "wcw-clash-seen";
const loadSeen = (): Set<string> => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
};
const saveSeen = (key: string) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([key, ...loadSeen()].slice(0, 40)));
  } catch {}
};

/** "Dinner on Thu now clashes with Sam's shift. New best bet: Sat 19:00." */
export function RescuePrompt(props: { s: State; now: number }) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ s, now }: { s: State; now: number }) {
  const undoToast = useUndoToast();
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const [seen] = useState(loadSeen);
  const list = clashes(s, now, new Set([...seen, ...gone]));
  const c: Clash | undefined = list[0];
  if (!c) return null;
  const who = c.busy.map((id) => (id === ME ? tr("you") : memberName(s, id))).join(", ");
  const key = clashKey(c.event);
  const keep = () => { saveSeen(key); haptic("soft"); setGone((g) => new Set([...g, key])); };
  const move = () => {
    if (!c.bestBet) return;
    const before = c.event;
    const moved = { ...before, start: c.bestBet.start, end: c.bestBet.end };
    actions.put("events", moved);
    countStep("plan_rescued");
    haptic("success");
    setGone((g) => new Set([...g, key]));
    undoToast(tr("Moved “{plan}” to {when}", { plan: before.title, when: `${fmtDayShort(moved.start)}, ${fmtTime(moved.start)}` }), () => actions.put("events", before));
  };
  return (
    <Card padding={4} elevation="low" data-testid="rescue-prompt">
      <HStack gap={3} vAlign="start">
        <Tile hue={hueFor(c.space.kind)}><Icon icon={glyph("repeat")} /></Tile>
        <StackItem size="fill">
          <VStack gap={3}>
            <VStack gap={1}>
              <Text weight="semibold" textWrap="pretty">{tr("“{plan}” clashes with a shift now", { plan: c.event.title })}</Text>
              <Text type="supporting" color="secondary" textWrap="pretty">
                {tr("{when}: {who} marked busy.", { when: `${fmtDayShort(c.event.start)}, ${fmtTime(c.event.start)}`, who })}{" "}
                {c.bestBet ? tr("New best bet: {when}.", { when: `${fmtDayShort(c.bestBet.start)}, ${fmtTime(c.bestBet.start)}` }) : tr("No time everyone is free in the next two weeks yet.")}
              </Text>
            </VStack>
            <HStack gap={2} wrap="wrap">
              {c.bestBet
                ? <Button variant="primary" label={tr("Move it")} icon={<Icon icon={glyph("calendarCheck")} />} onClick={move} />
                : <Button variant="primary" label={tr("Find time")} href="/app/find-time" />}
              <Button variant="secondary" label={tr("Keep as is")} onClick={keep} />
            </HStack>
          </VStack>
        </StackItem>
      </HStack>
    </Card>
  );
}
