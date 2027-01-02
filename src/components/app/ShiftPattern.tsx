"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { asDate } from "@/components/ui/dateTypes";
import { addDays, fmtWeekdayNarrow, todayISO } from "@/lib/dates";
import { ROTATIONS, rotationById, shiftOn } from "@/lib/domain/rotation";
import { weekStartDay } from "@/lib/prefs";
import { shiftWord } from "@/lib/stamps";
import { ME } from "@/lib/store";
import { tr, useI18n } from "@/lib/i18n";

/**
 * Shift workers fill 4 weeks in one go from a common rota (WCW-049). Only empty days
 * are filled; working shifts are busy, days off can count as free 08:00–22:00,
 * and so can the evening after a day shift.
 */
export function ShiftPattern({ members, onApply, canKeep = false }: { members: { id: string; name: string }[]; onApply: (memberId: string, rotationId: string, start: string, offFree: boolean, afterFree: boolean, keep: boolean) => void; /** offer "keep it going" (only for your own rota, roadmap A2) */ canKeep?: boolean }) {
  const [memberId, setMemberId] = useState(members.find((m) => m.id === ME)?.id ?? members[0].id);
  const [rotationId, setRotationId] = useState(ROTATIONS[0].id);
  const [start, setStart] = useState(todayISO());
  const [offFree, setOffFree] = useState(true);
  const [afterFree, setAfterFree] = useState(true);
  const [keep, setKeep] = useState(true);
  useI18n();
  const r = rotationById(rotationId)!;
  // A one-week preview so the person can check the cycle lines up with their roster.
  const preview = Array.from({ length: 7 }, (_, i) => addDays(todayISO(), i)).map((d) => ({ d, sh: shiftOn(r, start, d) }));
  const word = { day: tr("Day"), night: tr("Night"), long: tr("24 h"), off: shiftWord("off") ?? "" };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onApply(memberId, rotationId, start, offFree, afterFree, canKeep && memberId === ME && keep); }}>
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>{tr("Shift pattern")}</Heading>
          <Text color="secondary">{tr("Fill the next 4 weeks from a rota. Shifts count as busy, and days you already filled in stay as they are.")}</Text>
        </VStack>
        {members.length > 1 && (
          <Selector label={tr("Whose shifts")} presentation="adaptive" value={memberId} onChange={(v) => v && setMemberId(v)} options={members.map((m) => ({ value: m.id, label: m.name }))} />
        )}
        <Selector label={tr("Pattern")} presentation="adaptive" value={rotationId} onChange={(v) => v && setRotationId(v)} options={ROTATIONS.map((x) => ({ value: x.id, label: tr(x.label), description: tr(x.hint) }))} />
        {!r.weekly && <DateInput label={tr("First day of the cycle")} description={tr("The day this whole pattern last started.")} value={asDate(start)} onChange={(v) => v && setStart(v)} format="date_weekday" weekStartsOn={weekStartDay()} />}
        <HStack gap={1} wrap="wrap" aria-label={tr("This week")}>
          {preview.map(({ d, sh }) => (
            <span key={d} className={`rota-day is-${sh.kind}`}><span>{fmtWeekdayNarrow(d)}</span><strong>{word[sh.kind]}</strong></span>
          ))}
        </HStack>
        <CheckboxInput label={tr("Count days off as free 08:00–22:00")} value={offFree} onChange={setOffFree} />
        {r.cycle.includes("D") || r.cycle.includes("W") ? <CheckboxInput label={tr("Free after a day shift, until 22:00")} value={afterFree} onChange={setAfterFree} /> : null}
        {canKeep && memberId === ME && <CheckboxInput label={tr("Keep it going: fill the weeks ahead by itself")} value={keep} onChange={setKeep} />}
        <Button type="submit" variant="primary" size="lg" width="100%" label={canKeep && memberId === ME && keep ? tr("Fill and keep going") : tr("Fill 4 weeks")} />
      </VStack>
    </form>
  );
}

