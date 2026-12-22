"use client";
/** Portions per person, in halves: a child or a small eater is 0.5, someone away is 0. */
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { PORTION_MAX, setPortion, type Portion } from "@/lib/domain/meals";
import { formatLocale, useI18n } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { ME, memberName, type Space, type State } from "@/lib/store";

export function Portions({ s, space, value, onChange }: { s: State; space: Space; value: Portion[]; onChange: (p: Portion[]) => void }) {
  const { tr, trc } = useI18n();
  return (
    <VStack gap={1} role="group" aria-label={tr("Portions")}>
      <Text type="label">{tr("Portions")}</Text>
      {space.members.map((m) => {
        const n = value.find((p) => p.memberId === m.id)?.n ?? 0;
        const who = m.id === ME ? trc("person", "You") : memberName(s, m.id);
        const set = (v: number) => { haptic("select"); onChange(setPortion(value, m.id, v)); };
        return (
          <HStack key={m.id} justify="between" vAlign="center" gap={2}>
            <Text>{who}</Text>
            <HStack gap={2} vAlign="center">
              <IconButton size="lg" variant="ghost" label={tr("Less for {name}", { name: who })} icon={<Icon icon={glyph("minus")} />} isDisabled={n <= 0} onClick={() => set(n - 0.5)} />
              <span className="meal-n"><Text weight="semibold" hasTabularNumbers aria-live="polite">{n.toLocaleString(formatLocale())}</Text></span>
              <IconButton size="lg" variant="ghost" label={tr("More for {name}", { name: who })} icon={<Icon icon={glyph("plus")} />} isDisabled={n >= PORTION_MAX} onClick={() => set(n + 0.5)} />
            </HStack>
          </HStack>
        );
      })}
    </VStack>
  );
}
