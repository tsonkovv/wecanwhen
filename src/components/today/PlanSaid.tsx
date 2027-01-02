"use client";
/**
 * What follows an answer to "Did it happen?" (WCW-159, WCW-199): a small celebration and the weeks in a row, thanks to the
 * others, what it cost; or, with no guilt, a new time. One logic for the question of its own (KeptPrompt.tsx) and for the row
 * in "Today together" (DayTogether.tsx).
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { glyph } from "@/components/ui/glyph";
import { useToast } from "@/components/ui/toast";
import { celebrate } from "@/lib/celebrate";
import { COSTS_TOGETHER } from "@/lib/domain/costsTogether";
import type { SpaceKind } from "@/lib/domain/entitlements";
import { keptCount, milestoneReached, repaired, streakState, type KeptAnswer } from "@/lib/domain/kept";
import { hasExpense } from "@/lib/domain/simplify";
import { tr, trn } from "@/lib/i18n";
import { pausedDays } from "@/lib/lowDay";
import { answerPlan, keptLog, takeBackPlan } from "@/lib/planAnswer";
import { haptic } from "@/lib/prefs";
import { offerPro } from "@/lib/proTriggers";
import { sayInChat } from "@/lib/sayInChat";
import { SIMPLIFY } from "@/lib/simplify";
import { getState, ME, type CalEvent, type State } from "@/lib/store";
import { countFunnelStep, countStep } from "@/lib/togetherCount";

/** Kinds of space offered a shared monthly budget once a plan has been kept (it left setup). */
const BUDGET_KINDS = new Set<SpaceKind>(["couple", "household", "family"]);

export interface Said {
  plan: CalEvent; a: KeptAnswer;
  /** The weeks in a row and the plans kept, counting this one. */
  weeks: number; total: number;
  // WCW-199: a milestone (2/4/8/12 weeks) or a covered week carried on by this plan.
  milestone: number | null; isBack: boolean;
}

/** Keeps an answer, with everything that goes with it. `at`: where it was tapped. */
export function sayPlan(plan: CalEvent, a: KeptAnswer, today: string, at?: Element | null): Said {
  const was = keptLog(getState()!), before = streakState(was, today, pausedDays(was, getState()!));
  const log = answerPlan(plan, a), after = streakState(log, today, pausedDays(log, getState()!));
  // Moved is its own answer, not a miss (roadmap C3); neither touches the weeks in a row.
  if (a !== "kept") { haptic("soft"); return { plan, a, weeks: after.weeks, total: keptCount(log), milestone: null, isBack: false }; }
  const milestone = milestoneReached(before.weeks, after.weeks), isBack = repaired(before, after);
  if (milestone) countFunnelStep("streak_milestone");
  if (isBack) countFunnelStep("streak_repaired");
  countStep("plan_kept");
  celebrate(at);
  // WCW-189: after the celebration has played, the registry may offer the next step in Pro.
  offerPro("kept", plan.spaceId, 2600);
  return { plan, a, weeks: after.weeks, total: keptCount(log), milestone, isBack };
}

/** `title`: which plan, where more than one stands there. `more`: one more fact under it. `onGone`: a new time is being picked, so this is done. `onUndo`: it was a slip. */
export function PlanSaid({ s, said, title, more, onGone, onUndo }: { s: State; said: Said; title?: string; more?: string; onGone: () => void; onUndo?: () => void }) {
  const { plan, a, weeks, total, milestone, isBack } = said;
  const add = useAdd(), showToast = useToast();
  const [thanked, setThanked] = useState(false);
  const space = s.spaces.find((sp) => sp.id === plan.spaceId);
  const others = space?.members.filter((m) => m.id !== ME) ?? [];
  const back = onUndo && <Button variant="ghost" label={tr("Undo")} onClick={() => { haptic("soft"); takeBackPlan(plan); onUndo(); }} />;
  const which = title && <Text type="supporting" color="secondary">{title}</Text>;
  if (a !== "kept") return (
    <VStack gap={3}>
      <VStack gap={1} role="status">
        {which}
        <Text weight="semibold">{a === "moved" ? tr("Moved, not missed.") : tr("No worries, it happens.")}</Text>
        <Text type="supporting" color="secondary" textWrap="pretty">{a === "moved" ? tr("Put the new time in so it counts when it happens.") : tr("Pick another time while you still feel like it.")}</Text>
      </VStack>
      <HStack gap={2} wrap="wrap" className="plan-acts">
        <Button variant="primary" className="wrap-label" label={tr("Pick a new time")} icon={<Icon icon={glyph("calendar")} />} onClick={() => { onGone(); add("event", { title: plan.title, spaceId: plan.spaceId }); }} />
        {back}
      </HStack>
    </VStack>
  );
  // Simplify item 5 (WCW-185): the budget nudge waits for the space's first cost.
  const offerBudget = !!space && BUDGET_KINDS.has(space.kind) && !s.budgets.some((b) => b.spaceId === space.id) && (!SIMPLIFY || hasExpense(s, space.id));
  // One-tap thanks to the others in the space (WCW-199): the phone's share sheet, else copied.
  // No names, titles or times in the words: they know which evening it was.
  const thanks = async () => {
    haptic("tap");
    const text = weeks >= 2
      ? trn(weeks, "Thank you for our time together. {n} week in a row now.", "Thank you for our time together. {n} weeks in a row now.")
      : tr("Thank you for our time together.");
    if (!(await sayInChat(text, () => showToast({ body: tr("Copied. Paste it in your chat.") })))) return;
    countFunnelStep("kudos");
    setThanked(true);
  };
  const line = milestone ? trn(total, "{n} plan kept so far.", "{n} plans kept so far.")
    : isBack ? trn(weeks, "Back on track: {n} week in a row with a plan kept.", "Back on track: {n} weeks in a row with a plan kept.")
    : weeks >= 2 ? trn(weeks, "{n} week in a row with a plan kept.", "{n} weeks in a row with a plan kept.") : trn(total, "{n} plan kept so far.", "{n} plans kept so far.");
  return (
    <VStack gap={1} role="status">
      {which}
      <Text weight="semibold">{milestone ? trn(milestone, "{n} week in a row. That’s a milestone.", "{n} weeks in a row. That’s a milestone.") : tr("Nice. Time together, kept.")}</Text>
      <Text type="supporting" color="secondary" textWrap="pretty">{more ? `${line} ${more}` : line}</Text>
      <HStack gap={1} wrap="wrap" className="plan-acts">
        {others.length > 0 && !thanked && <Button variant="secondary" className="wrap-label" label={tr("Say thanks")} icon={<Icon icon={glyph("heart")} />} onClick={thanks} />}
        {COSTS_TOGETHER && others.length > 0 && !s.expenses.some((e) => e.eventId === plan.id) && <Button variant="secondary" className="wrap-label" label={tr("Add what it cost")} icon={<Icon icon={glyph("coins")} />} onClick={() => add("expense", { spaceId: plan.spaceId, planId: plan.id })} />}
        {/* The budget left setup (funnel brief 2026-12-19): offered once there is a kept plan to build on. */}
        {offerBudget && space && <Button variant="secondary" className="wrap-label" label={tr("Share a monthly budget too?")} icon={<Icon icon={glyph("coins")} />} href={`/app/space?id=${space.id}&tab=money`} />}
        {back}
      </HStack>
    </VStack>
  );
}
