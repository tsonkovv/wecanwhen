"use client";
/** What the cost form and "Add to several categories" ask in the same way (WCW-227): which day, who paid. The category is in ./CategoryRow.tsx, for pages that need no date field. */
import { useState } from "react";
import { DateInput } from "@astryxdesign/core/DateInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { asDate } from "@/components/ui/dateTypes";
import { glyph } from "@/components/ui/glyph";
import { addDays, fmtDateShort, todayISO } from "@/lib/dates";
import { useSyncStatus } from "@/lib/cloud/sync";
import { tr, trc } from "@/lib/i18n";
import { haptic, weekStartDay } from "@/lib/prefs";
import { ME, memberName, type Member, type Space, type State, type Task } from "@/lib/store";
import { ChipRow, ChipStrip } from "./Chips";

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

/** What people are called where you pick them. Who is on this device only says so: whoever joined since may have the same name (WCW-245). */
export function usePersonLabel(s: State) {
  const { onlyHere } = useSyncStatus();
  return (id: string) => (id === ME ? trc("person", "Me") : onlyHere.includes(id) ? tr("{name} (only on this device)", { name: memberName(s, id) }) : memberName(s, id));
}

/** Who a to-do can be given to. One the others have already can't go to somebody the account has no seat for (WCW-245); a new one waits with them. */
export function useTakers(s: State, members: Member[], editing?: Task) {
  const { onlyHere } = useSyncStatus(), labelOf = usePersonLabel(s);
  const isShared = !!editing && !onlyHere.includes(editing.id);
  return members.filter((m) => !isShared || m.id === editing.assignee || !onlyHere.includes(m.id)).map((m) => ({ value: m.id, label: labelOf(m.id) }));
}

/** Whoever put the money down; the person using the app is "Me". */
export function PaidByRow({ s, sp, value, onChange }: { s: State; sp: Space; value: string; onChange: (id: string) => void }) {
  const labelOf = usePersonLabel(s);
  const people = sp.members.map((m) => ({ value: m.id, label: labelOf(m.id) }));
  if (people.length > 6) return <Selector label={tr("Paid by")} value={value} onChange={(v) => v && onChange(v)} options={people} presentation="adaptive" />;
  return <ChipRow label={tr("Paid by")} isLabelShown chips={people} isPressed={(id) => id === value} onPress={onChange} />;
}
