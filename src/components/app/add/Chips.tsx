"use client";
/**
 * Choice chips for the Add forms (WCW-069). One row that scrolls sideways instead of
 * wrapping into ragged lines, a clear filled state for the chosen one, a tap haptic.
 * Today shows its ideas with these, so nothing heavy belongs in here: choosing a space, with
 * its searchable menu, is in SpaceChoice.tsx (WCW-269).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { HStack } from "@astryxdesign/core/HStack";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { haptic } from "@/lib/prefs";
import { QTY_MAX, QTY_PRESETS } from "@/lib/domain/qty";
import { leftOut } from "@/lib/fitRows";
import { tr } from "@/lib/i18n";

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
    if (!fits) strip.scrollTo({ left: Math.max(0, left - 26), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduced" ? "auto" : "smooth" });
  });
  return <span ref={ref} className="chip-strip" onScroll={(e) => { e.currentTarget.toggleAttribute("data-past", e.currentTarget.scrollLeft > 6); }}>{children}</span>;
}

/**
 * Suggestions as whole chips (Plamen 2026-12-16: "suggestions to make more sense"). A choice
 * row may scroll sideways, but an idea cut mid-word ("4 on, 4 o") reads as broken. These wrap,
 * and any chip that would start a row past `rows` is left out, so every idea shown is whole.
 * `pinLast` keeps the last child (an "Another pattern…" way out) and drops the one before it.
 */
export function IdeaRows({ label, rows = 2, pinLast = false, className, children }: {
  label: string;
  rows?: number;
  pinLast?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const fitted = useRef<{ kids: HTMLElement[]; words: string; width: number }>({ kids: [], words: "", width: -1 });
  const fit = useCallback(() => {
    const box = ref.current;
    if (!box) return;
    const kids = [...box.children] as HTMLElement[];
    for (const k of kids) k.hidden = false;
    const from = kids[0]?.offsetLeft ?? 0;
    const room = { width: box.clientWidth, gap: parseFloat(getComputedStyle(box).columnGap) || 0 };
    fitted.current = { kids, words: kids.map((k) => k.textContent).join("\n"), width: room.width };
    const out = leftOut(kids.map((k) => ({ top: k.offsetTop, left: k.offsetLeft - from, width: k.offsetWidth })), room, rows, pinLast);
    if (!out.includes(true)) return;
    kids.forEach((k, i) => { k.hidden = out[i]; });
    // Sizes are read in whole pixels: if the pinned one still lands a row lower, one more goes.
    const lines = () => new Set(kids.filter((k) => !k.hidden).map((k) => k.offsetTop)).size;
    if (pinLast) for (let i = out.indexOf(true) - 1; i > 0 && lines() > rows; i--) kids[i].hidden = true;
  }, [rows, pinLast]);
  // The same ideas still fit the way they did: a tap somewhere else on the screen doesn't measure them again.
  useLayoutEffect(() => {
    const kids = [...(ref.current?.children ?? [])], was = fitted.current;
    if (kids.length !== was.kids.length || kids.some((k, i) => k !== was.kids[i]) || kids.map((k) => k.textContent).join("\n") !== was.words) fit();
  });
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const ro = new ResizeObserver(() => { if (box.clientWidth !== fitted.current.width) fit(); });
    ro.observe(box);
    // A web font (Inter for Cyrillic) changes chip widths without changing the box.
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => { ro.disconnect(); document.fonts?.removeEventListener?.("loadingdone", fit); };
  }, [fit]);
  return <span ref={ref} role="group" aria-label={label} className={`idea-rows${className ? ` ${className}` : ""}`}>{children}</span>;
}

export type Chip = { value: string; label: string; icon?: ReactNode };

/** A labelled single row of chips. `label` is shown when `isLabelShown`, always given to screen readers. */
export function ChipRow({ label, isLabelShown = false, labelEnd, chips, isPressed, onPress, isMulti = false, description }: {
  label: string;
  isLabelShown?: boolean;
  /** A small button at the end of the label's line: a way out of these choices. */
  labelEnd?: ReactNode;
  chips: Chip[];
  isPressed: (value: string) => boolean;
  onPress: (value: string, on: boolean) => void;
  isMulti?: boolean;
  description?: ReactNode;
}) {
  const id = useId(); // made from the label it was the same for every row in Ukrainian and Bulgarian
  return (
    <VStack gap={2}>
      {isLabelShown && (
        <HStack gap={2} vAlign="center" justify="between">
          <Text type="label" id={id}>{label}</Text>
          {labelEnd && <span className="no-shrink section-action">{labelEnd}</span>}
        </HStack>
      )}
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

/**
 * How many (WCW-069, after the founder's "quantity selectors" reel): a −/+ stepper
 * for one more or less, and quick amounts for the usual pack sizes. The number
 * rolls as it changes; each step is a light select tick.
 */
export function QtyPicker({ value, onChange, label = tr("How many") }: { value: number; onChange: (n: number) => void; label?: string }) {
  const step = (n: number) => { if (n < 1 || n > QTY_MAX || n === value) return; haptic("select"); onChange(n); };
  return (
    <VStack gap={2}>
      <Text type="label">{label}</Text>
      <ChipStrip>
        <HStack gap={2} vAlign="center" role="group" aria-label={label}>
          <IconButton size="lg" variant="secondary" label={tr("One less")} icon={<Icon icon={glyph("minus")} />} isDisabled={value <= 1} onClick={() => step(value - 1)} />
          <Text weight="semibold" hasTabularNumbers aria-live="polite" className="qty-count">
            <RollingNumber value={String(value)} />
          </Text>
          <IconButton size="lg" variant="secondary" label={tr("One more")} icon={<Icon icon={glyph("plus")} />} isDisabled={value >= QTY_MAX} onClick={() => step(value + 1)} />
          {QTY_PRESETS.map((n) => (
            <ToggleButton key={n} label={`${n}`} isPressed={value === n} onPressedChange={() => step(value === n ? 1 : n)} />
          ))}
        </HStack>
      </ChipStrip>
    </VStack>
  );
}
