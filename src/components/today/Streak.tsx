"use client";
/**
 * Weekly streak on Today (WCW-199, Muse queue item 9): weeks in a row with a plan kept,
 * as a quiet row of eight weeks. It never says "broken": one quiet week is covered on its
 * own and a plan kept the week after carries it on; two quiet weeks just start the count
 * again, and the row disappears until there is something to show. No alerts. Device only.
 */
import { useEffect, useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { nextMilestone, streakState, type Streak, type WeekMark } from "@/lib/domain/kept";
import { FUNNEL_COUNT_ON } from "@/lib/domain/funnelCount";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { noteDaily } from "@/lib/funnel";
import { keptLog, keptPlanFor } from "@/lib/planAnswer";
import { pausedDays } from "@/lib/lowDay";
import { tr, trn } from "@/lib/i18n";
import type { State } from "@/lib/store";

/** The streak worth showing on Today, or null: two weeks or more, or one week with a quiet week covered. */
export function streakFor(s: State, today: string): Streak | null {
  const log = keptLog(s), st = streakState(log, today, pausedDays(log, s));
  return st.weeks >= 2 || st.frozen ? st : null;
}

const MARK_LABEL: Record<WeekMark, string> = { kept: "kept", paused: "paused", covered: "covered", open: "open", none: "none" };

/** What is next for the run, never a scolding. `isLastOpen`: how last week was isn't said yet. A week with points and no plan wasn't a quiet one (WCW-261). */
export function runLine(st: Streak, isLastOpen = false): string {
  const next = nextMilestone(st.weeks);
  return st.frozen && !isLastOpen
    ? TOGETHER_SCORE ? tr("No plan was kept last week, so your streak waited. Keep one this week and it carries on.") : tr("Last week was quiet, so your streak waited. Keep one plan this week and it carries on.")
    : next ? trn(next - st.weeks, "{n} more week to the next milestone.", "{n} more weeks to the next milestone.") : tr("Time together, week after week.");
}
export const EightWeeks = ({ st }: { st: Streak }) => <HStack gap={1} aria-hidden="true">{st.marks.map((m, i) => <span key={i} className="streak-week" data-mark={MARK_LABEL[m]} />)}</HStack>;

export function StreakRow({ s, now, today }: { s: State; now: number; today: string }) {
  // While "Did it happen?" is waiting, that card tells the streak once answered: no second count under it.
  const [st] = useState(() => (keptPlanFor(s, now) ? null : streakFor(s, today)));
  useEffect(() => {
    if (!st || !FUNNEL_COUNT_ON) return;
    noteDaily("streak_view", today);
    if (st.frozen) noteDaily("streak_frozen", today);
  }, [st, today]);
  if (!st) return null;
  return (
    <Card variant="muted" padding={4} data-testid="streak" data-frozen={st.frozen || undefined}>
      <VStack gap={3}>
        <VStack gap={1}>
          <Text weight="semibold">{trn(st.weeks, "{n} week in a row with time together", "{n} weeks in a row with time together")}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{runLine(st)}</Text>
        </VStack>
        <EightWeeks st={st} />
      </VStack>
    </Card>
  );
}
