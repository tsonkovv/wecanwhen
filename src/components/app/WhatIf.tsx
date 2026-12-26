"use client";
/**
 * What if I take a shift / swap one off? (roadmap 2026-12-20, B2, Pro). Shows the time
 * together you would lose or gain; nothing is saved until "Make the change".
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { useToast } from "@/components/ui/toast";
import { atLocal, clockFormat, fmtDayShort, fmtTimeRange, intervalFrom } from "@/lib/dates";
import { tr, trn } from "@/lib/i18n";
import { actions, type Space, type State } from "@/lib/store";
import { simulate, type Span, type WhatIf as Change, type WhatIfResult } from "@/lib/whatIf";

export function WhatIf({ s, space, days, minHours, onDone }: { s: State; space: Space; days: string[]; minHours: number; onDone: () => void }) {
  const showToast = useToast();
  const [kind, setKind] = useState<Change["kind"]>("extra");
  const [day, setDay] = useState(days[1] ?? days[0]);
  const [from, setFrom] = useState("17:00");
  const [to, setTo] = useState("23:00");
  const span = intervalFrom(day, from, to);
  const r = span.end > span.start ? simulate(s, space, { kind, ...span }, minHours) : null;
  const line = (w: Span) => `${fmtDayShort(w.start)} · ${fmtTimeRange(w.start, w.end, true)}`;

  const apply = () => {
    if (!r) return;
    const old = s.availability.filter((a) => r.edit.removeIds.includes(a.id));
    onDone();
    swapWithUndo(showToast, r.edit.removeIds, r.edit.add, old);
  };

  return (
    <VStack gap={4} data-testid="what-if">
      <Text type="supporting" color="secondary">{tr("Try a change and see what it does to your time together. Nothing is saved until you make the change.")}</Text>
      <SegmentedControl label={tr("Change")} value={kind} onChange={(v) => setKind(v as Change["kind"])} layout="fill">
        <SegmentedControlItem value="extra" label={tr("+ Shift")} />
        <SegmentedControlItem value="off" label={tr("Day off")} />
      </SegmentedControl>
      <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Day")}>
        {days.map((d) => <ToggleButton key={d} label={fmtDayShort(atLocal(d, "12:00"))} isPressed={d === day} onPressedChange={() => setDay(d)}>{fmtDayShort(atLocal(d, "12:00"))}</ToggleButton>)}
      </HStack>
      <HStack gap={2}>
        <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => v && setFrom(v)} width="100%" hourFormat={clockFormat()} />
        <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => v && setTo(v)} width="100%" hourFormat={clockFormat()} />
      </HStack>
      <Card variant={r && r.lost.length ? "orange" : r && r.gained.length ? "green" : "muted"} padding={3} aria-live="polite">
        {!r || (!r.lost.length && !r.gained.length) ? (
          <Text type="body">{tr("No change to your time together.")}</Text>
        ) : (
          <VStack gap={2}>
            {r.lost.length > 0 && <Text type="body" weight="semibold">{trn(r.lost.length, "You’d lose {n} time together", "You’d lose {n} times together")}</Text>}
            {r.lost.map((w) => <Text key={`l${w.start}`} type="body">− {line(w)}</Text>)}
            {r.gained.length > 0 && <Text type="body" weight="semibold">{trn(r.gained.length, "You’d gain {n} time together", "You’d gain {n} times together")}</Text>}
            {r.gained.map((w) => <Text key={`g${w.start}`} type="body">+ {line(w)}</Text>)}
          </VStack>
        )}
      </Card>
      <div className="whatif-actions">
        <Button variant="secondary" size="lg" width="100%" label={tr("Cancel")} onClick={onDone} />
        <Button variant="primary" size="lg" width="100%" label={tr("Make the change")} isDisabled={!r} onClick={apply} />
      </div>
    </VStack>
  );
}

/** Writes the change, with Undo putting the old entries back. */
function swapWithUndo(showToast: ReturnType<typeof useToast>, removeIds: string[], add: WhatIfResult["edit"]["add"], old: State["availability"]) {
  const added = actions.swapAvailability(removeIds, add);
  const dismiss = showToast({
    body: tr("Changed. Everyone sees your new times."),
    endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.swapAvailability(added, old); dismiss(); }} />,
  });
}
