"use client";
/**
 * An empty Timeline offers a one-tap start (WCW-092, founder: "widgets can be smarter").
 * Tap the pattern you work and the next four weeks fill in, in every space you're in,
 * with Undo. Only days you left empty are filled (src/lib/fill.ts). Anything else:
 * Paint my shifts.
 */
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { ChipStrip } from "@/components/app/add/Chips";
import { showToast } from "@/components/ui/toast";
import { addDays } from "@/lib/dates";
import { rotationById } from "@/lib/domain/rotation";
import { rotationEntries } from "@/lib/fill";
import { haptic } from "@/lib/prefs";
import { actions, getState, ME } from "@/lib/store";

// [label, rotation id]. Weekly ones first: most people's week.
const STARTS: [string, string][] = [
  ["Office hours · Mon–Fri", "office"],
  ["Nights · Mon–Fri", "nights-5"],
  ["4 on, 4 off · days", "4on4off-day"],
  ["4 on, 4 off · nights", "4on4off-night"],
  ["24 on, 48 off", "24-48"],
];

function fill(today: string, label: string, id: string) {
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
    body: `${label.split(" · ")[0]}: the next four weeks are filled in`,
    endContent: <Button label="Undo" variant="ghost" size="md" onClick={() => { actions.deleteAvailabilityMany(ids); dismiss(); }} />,
    });
}

export function TimelineStart({ today }: { today: string }) {
  return (
    <ChipStrip>
      <HStack gap={2} role="group" aria-label="Your work pattern" className="quick-ideas">
        {STARTS.map(([label, id]) => <Button key={id} variant="ghost" label={label} onClick={() => fill(today, label, id)} />)}
        <Button variant="ghost" label="Something else" href="/app/paint" />
      </HStack>
    </ChipStrip>
  );
}
