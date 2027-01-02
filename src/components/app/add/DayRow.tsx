"use client";
import { useEffect, useState, type ComponentType } from "react";
import type { DateInputProps } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { asDate } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { addDays, fmtDateShort, fmtWeekdayShort } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { haptic, weekStartDay } from "@/lib/prefs";
import { ChipStrip } from "./Chips";

/** This day and the six after it: any day of the week is one tap. */
export const weekFrom = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(day, i));

/**
 * The days it could be, one tap each, and any other one behind the last.
 * `Field` is what "Pick day" opens: a form gives its own DateInput, Today the one that comes later (today/DayField).
 */
export function DayRow({ Field, days, value, today, canClear, onPick }: { Field: ComponentType<DateInputProps> & { ahead?: () => void }; days: string[]; value?: string; today: string; /** Tapping the chosen day takes it away. */ canClear?: boolean; onPick: (day: string | null) => void }) {
  const [picking, setPicking] = useState(false);
  useEffect(() => Field.ahead?.(), [Field]); // these days are on screen, so "Pick day" can be tapped next
  const all = value && !days.includes(value) ? [...days, value].sort() : days;
  const label = (d: string) => d === today ? tr("Today") : d === addDays(today, 1) ? tr("Tomorrow") : d === addDays(today, -1) ? tr("Yesterday") : d > today && d < addDays(today, 7) ? `${fmtWeekdayShort(d)} ${Number(d.slice(8))}` : fmtDateShort(d);
  return (
    <VStack gap={2}>
      <ChipStrip>
        <HStack gap={2} role="group" aria-label={tr("Quick days")}>
          {all.map((d) => <ToggleButton key={d} label={label(d)} isPressed={value === d} onPressedChange={(on) => { haptic("tap"); setPicking(false); onPick(on || !canClear ? d : null); }} />)}
          <ToggleButton label={tr("Pick day")} icon={<Icon icon={glyph("calendar")} />} isPressed={picking} onPressedChange={(on) => { haptic("tap"); setPicking(on); }} />
        </HStack>
      </ChipStrip>
      {picking && <Field label={tr("Day")} isLabelHidden value={value ? asDate(value) : undefined} onChange={(v) => { if (v || canClear) onPick(v ?? null); }} format="date_weekday" weekStartsOn={weekStartDay()} />}
    </VStack>
  );
}
