"use client";
/**
 * Roadmap 2026-12-20 Batch A on Today:
 * - Countdown (A3): "Next evening together · in 2 days · Thu 24 Dec, 19:00", from the
 *   next shared plan or the next time everyone has marked free, whichever is first.
 * - RescuePrompt (A2): a plan someone's shift now runs into, with the new best bet and
 *   one tap to move it. Nothing changes until Move is tapped; Keep hides it for that time.
 */
import { useEffect, useState } from "react";
import { AvatarGroup } from "@astryxdesign/core/AvatarGroup";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { LANES_MAX, Overlap } from "./Overlap";
import { useAdd } from "@/components/app/add/AddSheet";
import { Fold } from "@/components/ui/Fold";
import { Face } from "@/components/ui/Face";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { fmtDayShort, fmtTime, fmtTimeRange, hhmmFromMs, isoFromMs } from "@/lib/dates";
import { nextTogether, type Part, type Together } from "@/lib/countdown";
import { noteDaily } from "@/lib/funnel";
import { haptic } from "@/lib/prefs";
import { clashes, clashKey, type Clash } from "@/lib/rescue";
import { countStep } from "@/lib/togetherCount";
import { actions, memberName, ME, type State } from "@/lib/store";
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

/** Free already: the picture shows what is left of it, from the next half hour, not how long it was. */
const HALF_HOUR = 1_800_000;
const nextHalfHour = (ms: number) => Math.ceil(ms / HALF_HOUR) * HALF_HOUR;

/** The countdown card, or null when there is nothing shared to count down to (the old rows take over). */
export function Countdown({ s, now }: { s: State; now: number }) {
  const add = useAdd();
  const [t] = useState<Together | null>(() => nextTogether(s, now));
  useEffect(() => {
    if (t?.kind === "free") noteDaily("overlap_shown", isoFromMs(now));
  }, [t, now]);
  if (!t) return null;
  const label = t.kind === "plan" ? tr("Next plan together") : t.now ? tr("Free together now") : tr(NEXT_LABEL[t.part]);
  const when = t.kind === "free" && t.now
    ? tr("Until {time}", { time: fmtTime(t.end) })
    : `${fmtDayShort(t.start)} · ${t.kind === "plan" && t.event.allDay ? tr("All day") : fmtTimeRange(t.start, t.end)}`;
  return (
    <Card variant="green" padding={5} elevation="low" data-testid="countdown">
      <VStack gap={3}>
        <HStack gap={2} vAlign="center" justify="between">
          <Text type="label" color="secondary">{label}</Text>
          <HStack gap={1.5} vAlign="center"><span className={`swatch-dot hue-${hueFor(t.space.kind)}`} aria-hidden /><Text type="label" color="secondary">{spaceLabel(t.space)}</Text></HStack>
        </HStack>
        <VStack gap={1}>
          <Heading level={2} type="display-3">{t.kind === "free" && t.now ? tr("Right now") : untilWords(t.start, now)}</Heading>
          {t.kind === "plan" && <Text size="lg" weight="semibold">{t.event.title}</Text>}
          <Text size="lg" hasTabularNumbers>{when}</Text>
        </VStack>
        {t.kind === "free" && t.space.members.length <= LANES_MAX ? (
          <Overlap s={s} space={t.space} start={t.now ? Math.min(nextHalfHour(now), t.end) : t.start} end={t.end} />
        ) : (
          <AvatarGroup size="sm">
            {t.space.members.map((m) => <Face key={m.id} s={s} id={m.id} />)}
          </AvatarGroup>
        )}
        <HStack gap={2} wrap="wrap" className="hero-actions">
          {t.kind === "free" ? (
            <Button
              variant="primary"
              label={tr("Plan something")}
              icon={<Icon icon={glyph("plus")} />}
              onClick={() => {
                const start = Math.max(t.start, now);
                add("event", { date: isoFromMs(start), spaceId: t.space.id, from: hhmmFromMs(start), to: hhmmFromMs(Math.min(t.end, start + 2 * 3_600_000)), fromOverlap: true });
              }}
            />
          ) : (
            <Button variant="primary" label={tr("Open plan")} icon={<Icon icon={glyph("calendar")} />} href={`/app/calendar?date=${isoFromMs(t.start)}`} />
          )}
          <Button variant="ghost" label={tr("All free times")} href="/app/find-time" />
        </HStack>
      </VStack>
    </Card>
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
