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
import { msg, tr } from "@/lib/i18n";

// [label, its name in the toast, rotation id]. Weekly ones first: most people's week.
const STARTS: [string, string, string][] = [
  [msg("Office hours · Mon–Fri"), msg("Office hours"), "office"],
  [msg("Nights · Mon–Fri"), msg("Nights"), "nights-5"],
  [msg("4 on, 4 off · days"), msg("4 on, 4 off"), "4on4off-day"],
  [msg("4 on, 4 off · nights"), msg("4 on, 4 off"), "4on4off-night"],
  [msg("24 on, 48 off"), msg("24 on, 48 off"), "24-48"],
];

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
  return (
    <ChipStrip>
      <HStack gap={2} role="group" aria-label={tr("Your work pattern")} className="quick-ideas">
        {STARTS.map(([label, name, id]) => <Button key={id} variant="ghost" label={tr(label)} onClick={() => fill(today, name, id)} />)}
        <Button variant="ghost" label={tr("Something else")} href="/app/paint" />
      </HStack>
    </ChipStrip>
  );
}
