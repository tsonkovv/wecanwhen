"use client";
import { useEffect, useState } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { useSize } from "@astryxdesign/core/SizeContext";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { asDate } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { onDemand } from "@/components/ui/onDemand";
import { addDays, fmtDateShort, fmtWeekdayShort } from "@/lib/dates";
import { tr } from "@/lib/i18n";
import { haptic, weekStartDay } from "@/lib/prefs";
import { ChipStrip } from "./Chips";

/** As tall as the field it stands in for, which is taller on a page than in a sheet. */
const FieldToCome = () => <Skeleton height={`var(--size-element-${useSize(undefined)})`} />;
/** The field behind "Pick day", with its calendar: Today doesn't wait for it (WCW-269). */
const DayField = onDemand(() => import("@astryxdesign/core/DateInput").then((m) => m.DateInput), <FieldToCome />);

/** This day and the six after it: any day of the week is one tap. */
export const weekFrom = (day: string) => Array.from({ length: 7 }, (_, i) => addDays(day, i));

/** The days it could be, one tap each, and any other one behind the last. */
export function DayRow({ days, value, today, canClear, onPick }: { days: string[]; value?: string; today: string; /** Tapping the chosen day takes it away. */ canClear?: boolean; onPick: (day: string | null) => void }) {
  const [picking, setPicking] = useState(false);
  useEffect(() => DayField.ahead(), []); // these days are on screen, so "Pick day" can be tapped next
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
      {picking && <DayField label={tr("Day")} isLabelHidden value={value ? asDate(value) : undefined} onChange={(v) => { if (v || canClear) onPick(v ?? null); }} format="date_weekday" weekStartsOn={weekStartDay()} />}
    </VStack>
  );
}
