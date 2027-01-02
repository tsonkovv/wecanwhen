"use client";
/** Which space something goes in. In its own file, so Today's ideas don't bring the menu along (WCW-269). */
import { Selector } from "@astryxdesign/core/Selector";
import { hueFor } from "@/components/ui/spaceHue";
import { peopleCount } from "@/lib/counts";
import { tr } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";
import type { State } from "@/lib/store";
import { ChipRow } from "./Chips";

const dot = (kind: string) => <span className={`swatch-dot hue-${hueFor(kind)}`} aria-hidden />;
const MAX_SPACE_CHIPS = 5;

/** Where it goes. Few spaces: chips with each space's colour. Many: a menu you can search. */
export function SpaceChoice({ s, value, onChange, sharedOnly = false, isLabelHidden = false }: { s: State; value: string; onChange: (id: string) => void; sharedOnly?: boolean; isLabelHidden?: boolean }) {
  const spaces = s.spaces.filter((x) => !sharedOnly || x.kind !== "personal");
  // One space is no choice: say nothing rather than show a lone chip.
  if (spaces.length <= 1) return null;
  if (spaces.length <= MAX_SPACE_CHIPS) {
    return (
      <ChipRow
        label={tr("Space")}
        isLabelShown={!isLabelHidden}
        chips={spaces.map((x) => ({ value: x.id, label: spaceLabel(x), icon: dot(x.kind) }))}
        isPressed={(v) => v === value}
        onPress={(v) => onChange(v)}
      />
    );
  }
  return (
    <Selector
      label={tr("Space")}
      isLabelHidden={isLabelHidden}
      hasSearch
      searchPlaceholder={tr("Find a space")}
      presentation="adaptive"
      value={value}
      onChange={(v) => v && onChange(v)}
      options={spaces.map((x) => ({ value: x.id, label: spaceLabel(x), description: x.kind === "personal" ? tr("Only you") : peopleCount(x.members.length) }))}
    />
  );
}
