"use client";
/**
 * "Did it happen?" (WCW-159, App v2 brief): once a shared plan has passed, Today
 * asks once. Yes = a small celebration and the weeks-in-a-row count; No = no
 * guilt, a one-tap new time with the same title (PlanSaid.tsx).
 * With "Today together" on, a plan of its spaces is asked about there (WCW-261).
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Fold } from "@/components/ui/Fold";
import { Reflow } from "@/components/ui/Reflow";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { fmtDayShort } from "@/lib/dates";
import { answerFor } from "@/lib/domain/planAnswers";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import type { KeptAnswer } from "@/lib/domain/kept";
import { tr } from "@/lib/i18n";
import { skip } from "@/lib/kept";
import { keptPlanFor } from "@/lib/planAnswer";
import { haptic } from "@/lib/prefs";
import type { State } from "@/lib/store";
import { PlanSaid, sayPlan, type Said } from "./PlanSaid";

interface Props { s: State; now: number; today: string; /** only plans in these spaces */ where?: (spaceId: string) => boolean }

export function KeptPrompt(props: Props) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ s, now, today, where }: Props) {
  const [plan] = useState(() => keptPlanFor(s, now, where));
  const [said, setSaid] = useState<Said | null>(null);
  const [isGone, setGone] = useState(false);
  if (!plan || isGone) return null;
  // The rows of "Today together" ask about it by now, or somebody else has said it meanwhile (WCW-261).
  if (!said && ((where && !where(plan.spaceId)) || (TOGETHER_SCORE && answerFor(s.activity, plan)))) return null;
  const space = s.spaces.find((sp) => sp.id === plan.spaceId);
  const say = (a: KeptAnswer, at?: Element) => setSaid(sayPlan(plan, a, today, at));
  const close = () => { if (!said) skip(plan.id); haptic("soft"); setGone(true); };
  return (
    <Card padding={4} elevation="low" data-testid="kept-prompt">
      <HStack gap={3} vAlign="start">
        <Tile hue={hueFor(space?.kind ?? "couple")}><Icon icon={glyph(said?.a === "kept" ? "checkCircle" : "calendarCheck")} /></Tile>
        <StackItem size="fill">
          <Reflow isOpen>
            {said ? <PlanSaid s={s} said={said} onGone={() => setGone(true)} /> : (
              <VStack gap={3}>
                <VStack gap={1}>
                  <Text weight="semibold" textWrap="pretty">{tr("Did “{plan}” happen?", { plan: plan.title })}</Text>
                  <Text type="supporting" color="secondary">{fmtDayShort(plan.start)}</Text>
                </VStack>
                <HStack gap={2} wrap="wrap">
                  <Button variant="primary" label={tr("It happened")} icon={<Icon icon={glyph("check")} />} onClick={(e) => say("kept", e.currentTarget)} />
                  <Button variant="secondary" label={tr("We moved it")} onClick={() => say("moved")} />
                  <Button variant="secondary" label={tr("It didn’t")} onClick={() => say("missed")} />
                </HStack>
              </VStack>
            )}
          </Reflow>
        </StackItem>
        <IconButton label={said ? tr("Close") : tr("Not now")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={close} />
      </HStack>
    </Card>
  );
}
