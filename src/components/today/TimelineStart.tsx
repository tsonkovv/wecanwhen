"use client";
/**
 * An empty Timeline offers a one-tap start (WCW-092, founder: "widgets can be smarter").
 * The patterns follow the setup answer "When do you work?" (src/lib/timelineStarts.ts).
 * A tap fills the next four weeks, in every space you're in, with Undo. Only days you
 * left empty are filled (src/lib/fill.ts). Anything else: Paint my days.
 */
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { IdeaRows } from "@/components/app/add/Chips";
import { showToast } from "@/components/ui/toast";
import { addDays } from "@/lib/dates";
import { rotationById } from "@/lib/domain/rotation";
import { rotationEntries } from "@/lib/fill";
import { haptic, usePrefs } from "@/lib/prefs";
import { timelineStarts } from "@/lib/timelineStarts";
import { actions, getState, ME } from "@/lib/store";
import { tr } from "@/lib/i18n";

function fill(today: string, name: string, id: string) {
  const r = rotationById(id);
  if (!r) return;
  haptic("tap");
  const s = getState();
  const days = Array.from({ length: 28 }, (_, i) => addDays(today, i));
  const mine = s.spaces.filter((x) => x.members.some((m) => m.id === ME));
  // Rotating rotas start today; the person can move the start in Paint my shifts.
  const list = mine.flatMap((sp) => rotationEntries(s.availability, sp.id, ME, r, today, days, true));
  const ids = actions.addAvailabilityMany(list);
  if (!ids.length) return;
  haptic("success");
  const dismiss = showToast({
    body: tr("{pattern}: the next four weeks are filled in", { pattern: tr(name) }),
    endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { actions.deleteAvailabilityMany(ids); dismiss(); }} />,
    });
}

export function TimelineStart({ today }: { today: string }) {
  const { work } = usePrefs();
  const { hint, starts, other } = timelineStarts(work);
  return (
    <VStack gap={2}>
      <Text color="secondary" textWrap="pretty">{tr(hint)}</Text>
      <IdeaRows label={tr("Your work pattern")} className="quick-ideas" rows={3} pinLast>
        {starts.map(({ label, name, rotation }) => <Button key={rotation} variant="ghost" label={tr(label)} onClick={() => fill(today, name, rotation)} />)}
        <Button variant="ghost" label={tr(other)} href="/app/paint" />
      </IdeaRows>
    </VStack>
  );
}
