"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { ProLock } from "@/components/today/ProPrompt";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { actions } from "@/lib/store";
import type { BudgetRead } from "./read";

/** No budget yet: what it is for, and one tap to take over what the months so far came to. */
export function BudgetStart({ b, onSet, isQuiet = false }: { b: BudgetRead; onSet: () => void; /** The screen's main action is another one (the page: Add a cost). */ isQuiet?: boolean }) {
  const usual = Math.round((b.m?.usualMinor ?? 0) / 100) * 100; // a plan is a round figure: €1,347, not €1,346.67
  return (
    <Card padding={4} data-tour={isQuiet ? "spend-goals" : undefined}>
      <VStack gap={3}>
        <HStack gap={3} vAlign="center">
          <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
          <VStack gap={0.5}>
            <Text weight="semibold">{tr("What do you share each month?")}</Text>
            <Text color="secondary" textWrap="pretty">{tr("{space}: rent, bills, groceries. Put in what each costs and watch the month fill up.", { space: spaceLabel(b.sp) })}</Text>
          </VStack>
        </HStack>
        <HStack gap={2} wrap="wrap">
          {usual > 0 ? <Button variant="secondary" label={tr("Use your usual {amount}", { amount: b.fmt(usual) })} onClick={() => { actions.setBudget(b.sp.id, b.currency, usual); haptic("success"); }} /> : null}
          <Button variant={isQuiet ? "secondary" : "primary"} label={tr("Set a budget")} onClick={onSet} />
        </HStack>
      </VStack>
    </Card>
  );
}

/** Without Pro (WCW-D76): what the budget adds. Today has one Pro prompt for all its locked cards, so there only a quiet lock. */
export function BudgetLocked({ spaceId, place }: { spaceId: string; place: "today" | "space" | "page" }) {
  return (
    <Card padding={4} data-testid="budget-locked" data-tour={place === "page" ? "spend-goals" : undefined}>
      <HStack gap={3} vAlign="start">
        <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
        <VStack gap={2}>
          <VStack gap={0.5}>
            <Text weight="semibold">{tr("One budget for the month")}</Text>
            <Text color="secondary" textWrap="pretty">
              {place === "today" ? tr("Rent, bills, groceries and the rest, each with its amount. See where the month goes and who has paid their part.")
                : place === "space" ? tr("Rent, bills, groceries and the rest, each with its amount. See where the month goes and who has paid their part. Part of Pro.")
                : tr("Rent, bills, groceries and the rest, each with its amount, and goals to stay under. See what you can spend a day, where the money goes, how months compare and who paid what. Part of Pro.")}
            </Text>
          </VStack>
          {place === "today" ? <ProLock /> : <HStack><Button variant="secondary" label={tr("See Pro")} href={`/app/pro?space=${encodeURIComponent(spaceId)}`} /></HStack>}
        </VStack>
      </HStack>
    </Card>
  );
}
