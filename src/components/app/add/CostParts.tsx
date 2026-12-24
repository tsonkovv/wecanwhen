"use client";
/** What the cost form and "Add to several categories" ask in the same way (WCW-227): which category, which day, who paid. */
import { useState, type ReactNode } from "react";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { hues, Swatch } from "@/components/app/BudgetChart";
import { asDate } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { addDays, fmtDateShort, todayISO } from "@/lib/dates";
import { categoryKey, OTHER_ID, type BudgetCategory } from "@/lib/domain/budget";
import { tr, trc } from "@/lib/i18n";
import { haptic, weekStartDay } from "@/lib/prefs";
import { ME, memberName, type Space, type State } from "@/lib/store";
import { ChipRow, ChipStrip } from "./Chips";

/** The budget's categories as chips in its own order and colours, "Other" last. `value` is a line's id, OTHER_ID, or null for none yet; `onPick` gets what a cost keeps. */
export function CategoryRow({ lines, value, onPick, label = tr("Category"), isLabelShown = true, children }: {
  lines: readonly BudgetCategory[];
  value: string | null;
  onPick: (category: string) => void;
  label?: string;
  isLabelShown?: boolean;
  children?: ReactNode;
}) {
  const hue = hues(lines);
  return (
    <ChipRow
      label={label}
      isLabelShown={isLabelShown}
      chips={[...lines.map((c) => ({ value: c.id, label: c.name, icon: <Swatch hue={hue.get(c.id)} /> })), { value: OTHER_ID, label: tr("Other"), icon: <Swatch hue="other" /> }]}
      isPressed={(id) => id === value}
      onPress={(id) => { const line = lines.find((c) => c.id === id); onPick(line ? categoryKey(line) : OTHER_ID); }}
      description={children}
    />
  );
}

/** Today, yesterday or any other day. */
export function WhenRow({ day, onChange }: { day: string; onChange: (day: string) => void }) {
  const [picking, setPicking] = useState(false);
  const today = todayISO();
  const near: [string, string][] = [[today, tr("Today")], [addDays(today, -1), tr("Yesterday")]];
  const isFar = !near.some(([d]) => d === day);
  return (
    <VStack gap={2}>
      <Text type="label" id="cost-when">{tr("When")}</Text>
      <ChipStrip>
        <HStack gap={2} role="group" aria-labelledby="cost-when">
          {near.map(([d, label]) => (
            <ToggleButton key={d} label={label} isPressed={day === d && !picking} onPressedChange={() => { haptic("tap"); setPicking(false); onChange(d); }} />
          ))}
          <ToggleButton label={isFar ? fmtDateShort(day) : tr("Pick day")} icon={<Icon icon={glyph("calendar")} />} isPressed={picking || isFar} onPressedChange={() => { haptic("tap"); setPicking(!picking); }} />
        </HStack>
      </ChipStrip>
      {picking && <DateInput label={tr("When")} isLabelHidden value={asDate(day)} onChange={(d) => { if (d) onChange(d); }} format="date_weekday" weekStartsOn={weekStartDay()} />}
    </VStack>
  );
}

/** Whoever put the money down; the person using the app is "Me". */
export function PaidByRow({ s, sp, value, onChange }: { s: State; sp: Space; value: string; onChange: (id: string) => void }) {
  const people = sp.members.map((m) => ({ value: m.id, label: m.id === ME ? trc("person", "Me") : memberName(s, m.id) }));
  if (people.length > 6) return <Selector label={tr("Paid by")} value={value} onChange={(v) => v && onChange(v)} options={people} presentation="adaptive" />;
  return <ChipRow label={tr("Paid by")} isLabelShown chips={people} isPressed={(id) => id === value} onPress={onChange} />;
}
