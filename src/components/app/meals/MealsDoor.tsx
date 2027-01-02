"use client";
/** The way into Meals from a shared space: an offer until this person turns it on, then what's for dinner. */
import { useEffect } from "react";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { todayISO } from "@/lib/dates";
import { useI18n } from "@/lib/i18n";
import { countMeal, mealsBetween } from "@/lib/meals";
import { usePrefs } from "@/lib/prefs";
import type { Space, State } from "@/lib/store";

export function MealsDoor({ s, sp }: { s: State; sp: Space }) {
  const { tr } = useI18n();
  const { meals } = usePrefs();
  const hidden = meals === false;
  useEffect(() => { if (!hidden) countMeal("meals_offered"); }, [hidden]);
  if (hidden) return null;
  const today = todayISO();
  const tonight = meals ? mealsBetween(s, sp.id, today, today)[0] : undefined;
  return (
    <ClickableCard label={tr("Meals")} href={`/app/meals?space=${sp.id}`} padding={4} data-testid="meals-door">
      <HStack gap={3} vAlign="center">
        <Tile hue="orange"><Icon icon={glyph("utensils")} /></Tile>
        <VStack gap={0.5}>
          <Text weight="semibold">{meals ? tr("Meals") : tr("Meals (beta)")}</Text>
          <Text type="supporting" color="secondary">{tonight ? tr("Tonight: {meal}", { meal: tonight.title }) : tr("Plan dinners on evenings you share")}</Text>
        </VStack>
      </HStack>
    </ClickableCard>
  );
}
