"use client";
/**
 * An empty Timeline offers a one-tap start (WCW-092, founder: "widgets can be smarter").
 * Four plain answers to "When do you work?", each drawn as a tiny week (src/lib/timelineStarts.ts);
 * the setup answer stands out. Weekdays / Nights fill the next four weeks at once, in every
 * space you're in, with Undo; only days you left empty are filled (src/lib/fill.ts). Shifts and
 * It varies open Paint my days (the rota list, or painting).
 */
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Icon } from "@astryxdesign/core/Icon";
import { useRouter } from "next/navigation";
import { glyph } from "@/components/ui/glyph";
import { showToast } from "@/components/ui/toast";
import { addDays } from "@/lib/dates";
import { rotationById } from "@/lib/domain/rotation";
import { rotationEntries } from "@/lib/fill";
import { haptic, usePrefs } from "@/lib/prefs";
import { START_CHOICES, primaryStart } from "@/lib/timelineStarts";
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

/** A week in seven ticks, the same look as the strip above once it's filled. */
function MiniWeek({ week }: { week: string }) {
  return (
    <span className="tl-mini" aria-hidden>
      {[...week].map((d, i) => <i key={i} className={`tl-mini-day is-${d === "W" ? "day" : d === "N" ? "night" : d === "?" ? "some" : "off"}`} />)}
    </span>
  );
}

export function TimelineStart({ today }: { today: string }) {
  const { work } = usePrefs();
  const router = useRouter();
  const primary = primaryStart(work);
  return (
    <VStack gap={2}>
      <Text weight="semibold" id="tl-start-q">{tr("When do you work?")}</Text>
      <span className="tl-start" role="group" aria-labelledby="tl-start-q">
        {START_CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            className="tl-start-choice"
            data-primary={c.id === primary || undefined}
            aria-label={c.rotation
              ? tr("{label}, {hint}: fills your next four weeks", { label: tr(c.label), hint: tr(c.hint) })
              : `${tr(c.label)}, ${tr(c.hint)}`}
            onClick={() => {
              if (c.rotation) return fill(today, c.label, c.rotation);
              haptic("tap");
              router.push(c.href!);
            }}
          >
            <MiniWeek week={c.week} />
            <span className="tl-start-text">
              <Text weight="semibold">{tr(c.label)}</Text>
              <Text type="supporting" color="secondary" hasTabularNumbers>{tr(c.hint)}</Text>
            </span>
            {c.href && <Icon icon={glyph("arrowRight")} size="sm" color="secondary" />}
          </button>
        ))}
      </span>
    </VStack>
  );
}
