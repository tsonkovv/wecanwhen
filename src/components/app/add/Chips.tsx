"use client";
/**
 * Choice chips for the Add forms (WCW-069). One row that scrolls sideways instead of
 * wrapping into ragged lines, a clear filled state for the chosen one, a tap haptic.
 * Spaces show as chips with their colour while there are few; past that, a searchable menu.
 */
import { peopleCount } from "@/lib/counts";
import { useEffect, useRef, type ReactNode } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { hueFor } from "@/components/ui/spaceHue";
import { haptic } from "@/lib/prefs";
import type { State } from "@/lib/store";

/**
 * The sideways row itself. Keeps the chosen chip in view: when something else picks it
 * (typing "Fri 7pm", a default), the row slides to show it instead of hiding it past the edge.
 */
export function ChipStrip({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const strip = ref.current;
    const on = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    // Only when the choice changes, so a row you scrolled yourself stays where you left it.
    const key = on?.getAttribute("aria-label") ?? null;
    if (!strip || !on || key === shown.current) return;
    shown.current = key;
    const left = on.offsetLeft - strip.offsetLeft;
    const fits = left >= strip.scrollLeft && left + on.offsetWidth <= strip.scrollLeft + strip.clientWidth - 20;
    if (!fits) strip.scrollTo({ left: Math.max(0, left - 6), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced" ? "auto" : "smooth" });
  });
  return <span ref={ref} className="chip-strip">{children}</span>;
}

export type Chip = { value: string; label: string; icon?: ReactNode };

/** A labelled single row of chips. `label` is shown when `isLabelShown`, always given to screen readers. */
export function ChipRow({ label, isLabelShown = false, chips, isPressed, onPress, isMulti = false, description }: {
  label: string;
  isLabelShown?: boolean;
  chips: Chip[];
  isPressed: (value: string) => boolean;
  onPress: (value: string, on: boolean) => void;
  isMulti?: boolean;
  description?: ReactNode;
}) {
  const id = `chips-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <VStack gap={2}>
      {isLabelShown && <Text type="label" id={id}>{label}</Text>}
      <ChipStrip>
        <HStack gap={2} role="group" {...(isLabelShown ? { "aria-labelledby": id } : { "aria-label": label })}>
          {chips.map((c) => (
            <ToggleButton
              key={c.value}
              label={c.label}
              icon={c.icon}
              pressedIcon={isMulti ? <Icon icon={glyph("check")} /> : c.icon}
              isPressed={isPressed(c.value)}
              onPressedChange={(on) => { haptic("tap"); onPress(c.value, on); }}
            />
          ))}
        </HStack>
      </ChipStrip>
      {description}
    </VStack>
  );
}

const dot = (kind: string) => <span className={`swatch-dot hue-${hueFor(kind)}`} aria-hidden />;
const MAX_SPACE_CHIPS = 5;

/** Where it goes. Few spaces: chips with each space's colour. Many: a menu you can search. */
export function SpaceChoice({ s, value, onChange, sharedOnly = false }: { s: State; value: string; onChange: (id: string) => void; sharedOnly?: boolean }) {
  const spaces = s.spaces.filter((x) => !sharedOnly || x.kind !== "personal");
  // One space is no choice: say nothing rather than show a lone chip.
  if (spaces.length <= 1) return null;
  if (spaces.length <= MAX_SPACE_CHIPS) {
    return (
      <ChipRow
        label="Space"
        isLabelShown
        chips={spaces.map((x) => ({ value: x.id, label: x.name, icon: dot(x.kind) }))}
        isPressed={(v) => v === value}
        onPress={(v) => onChange(v)}
      />
    );
  }
  return (
    <Selector
      label="Space"
      hasSearch
      searchPlaceholder="Find a space"
      presentation="adaptive"
      value={value}
      onChange={(v) => v && onChange(v)}
      options={spaces.map((x) => ({ value: x.id, label: x.name, description: x.kind === "personal" ? "Only you" : peopleCount(x.members.length) }))}
    />
  );
}
