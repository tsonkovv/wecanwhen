"use client";
/**
 * "Did it happen?" (WCW-159, App v2 brief): once a shared plan has passed, Today
 * asks once. Yes = a small celebration and the weeks-in-a-row count; No = no
 * guilt, a one-tap new time with the same title. Answers stay on this device.
 */
import { useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { useAdd } from "@/components/app/add/AddSheet";
import { celebrate } from "@/lib/celebrate";
import { offerPro } from "@/lib/proTriggers";
import { fmtDayShort, isoFromMs } from "@/lib/dates";
import { planToAsk, streakWeeks, keptCount } from "@/lib/domain/kept";
import { loadKept, loadPaused, loadSkipped, saveKept, skip } from "@/lib/kept";
import { countStep } from "@/lib/togetherCount";
import { haptic } from "@/lib/prefs";
import { ME, type State } from "@/lib/store";
import type { SpaceKind } from "@/lib/domain/entitlements";
import { tr, trn } from "@/lib/i18n";
import { SIMPLIFY } from "@/lib/simplify";
import { hasExpense } from "@/lib/domain/simplify";

/** Kinds of space offered a shared monthly budget once a plan has been kept (it left setup). */
const BUDGET_KINDS = new Set<SpaceKind>(["couple", "household", "family"]);

/** The shared plan that just passed and hasn't been answered yet, or null (also used by the weekly card). */
export function keptPlanFor(s: State, now: number) {
  const shared = new Set(s.spaces.filter((sp) => sp.members.some((m) => m.id !== ME)).map((sp) => sp.id));
  return planToAsk(s.events, shared, loadKept(), now, loadSkipped());
}

type Phase = "ask" | "kept" | "moved" | "missed" | "gone";

export function KeptPrompt({ s, now, today }: { s: State; now: number; today: string }) {
  const add = useAdd();
  const yes = useRef<HTMLDivElement>(null);
  const [plan] = useState(() => keptPlanFor(s, now));
  const [phase, setPhase] = useState<Phase>("ask");
  const [streak, setStreak] = useState(0);
  const [total, setTotal] = useState(0);
  if (!plan || phase === "gone") return null;
  const space = s.spaces.find((sp) => sp.id === plan.spaceId);
  const day = isoFromMs(plan.start);
  // Simplify item 5 (WCW-185): the budget nudge waits for the space's first cost.
  const offerBudget = !!space && BUDGET_KINDS.has(space.kind) && !s.budgets.some((b) => b.spaceId === space.id) && (!SIMPLIFY || hasExpense(s, space.id));

  const kept = () => {
    const log = saveKept(plan.id, "kept", day);
    setStreak(streakWeeks(log, today, loadPaused()));
    setTotal(keptCount(log));
    countStep("plan_kept");
    setPhase("kept");
    celebrate(yes.current);
    // WCW-187: after the celebration has played, the registry may offer the next step in Pro.
    offerPro("kept", plan.spaceId, 2600);
  };
  const missed = () => {
    saveKept(plan.id, "missed", day);
    haptic("soft");
    setPhase("missed");
  };
  // Roadmap C3: moved is its own answer, not a miss; it never touches the streak.
  const moved = () => {
    saveKept(plan.id, "moved", day);
    haptic("soft");
    setPhase("moved");
  };
  const close = () => { if (phase === "ask") skip(plan.id); haptic("soft"); setPhase("gone"); };

  return (
    <Card padding={4} elevation="low" data-testid="kept-prompt">
      <HStack gap={3} vAlign="start">
        <Tile hue={hueFor(space?.kind ?? "couple")}><Icon icon={glyph(phase === "kept" ? "checkCircle" : "calendarCheck")} /></Tile>
        <StackItem size="fill">
          <VStack gap={3}>
            {phase === "ask" && (
              <>
                <VStack gap={1}>
                  <Text weight="semibold" textWrap="pretty">{tr("Did “{plan}” happen?", { plan: plan.title })}</Text>
                  <Text type="supporting" color="secondary">{fmtDayShort(plan.start)}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  <div ref={yes}><Button variant="primary" label={tr("It happened")} icon={<Icon icon={glyph("check")} />} onClick={kept} /></div>
                  <Button variant="secondary" label={tr("We moved it")} onClick={moved} />
                  <Button variant="secondary" label={tr("It didn’t")} onClick={missed} />
                </HStack>
              </>
            )}
            {phase === "kept" && (
              <VStack gap={1} role="status">
                <Text weight="semibold">{tr("Nice. Time together, kept.")}</Text>
                <Text type="supporting" color="secondary" textWrap="pretty">
                  {streak >= 2 ? trn(streak, "{n} week in a row with a plan kept.", "{n} weeks in a row with a plan kept.") : trn(total, "{n} plan kept so far.", "{n} plans kept so far.")}
                </Text>
                {/* The budget left setup (funnel brief 2026-12-19): offered once there is a kept plan to build on. */}
                {offerBudget && space && (
                  <HStack gap={2} wrap="wrap">
                    <Button variant="secondary" label={tr("Share a monthly budget too?")} icon={<Icon icon={glyph("coins")} />} href={`/app/space?id=${space.id}&tab=money`} />
                  </HStack>
                )}
              </VStack>
            )}
            {(phase === "missed" || phase === "moved") && (
              <>
                <VStack gap={1} role="status">
                  <Text weight="semibold">{phase === "moved" ? tr("Moved, not missed.") : tr("No worries, it happens.")}</Text>
                  <Text type="supporting" color="secondary" textWrap="pretty">{phase === "moved" ? tr("Put the new time in so it counts when it happens.") : tr("Pick another time while you still feel like it.")}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  <Button variant="primary" label={tr("Pick a new time")} icon={<Icon icon={glyph("calendar")} />} onClick={() => { setPhase("gone"); add("event", { title: plan.title, spaceId: plan.spaceId }); }} />
                </HStack>
              </>
            )}
          </VStack>
        </StackItem>
        <IconButton label={phase === "ask" ? tr("Not now") : tr("Close")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={close} />
      </HStack>
    </Card>
  );
}
