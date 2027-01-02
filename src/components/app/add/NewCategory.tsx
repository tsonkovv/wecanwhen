"use client";
/** A category the budget doesn't have yet, made where a cost is added or sorted (WCW-244): one of the usual ones with a tap, or one in your own words. */
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { PRESET_ICON } from "@/components/app/BudgetChart";
import { glyph } from "@/components/ui/glyph";
import { MAX_LINES, missingPresets, PRESET_NAME, presetNamed, type NewLine, type PresetId } from "@/lib/domain/budget";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { IdeaRows } from "./Chips";

/** As it stands in its field. */
export type NewCategory = Omit<NewLine, "id">;

/** As the budget takes it: a usual one that was typed out is that one. Null without a name. `missing`: the usual ones it doesn't have. */
export function readNew(typed: NewCategory, missing: readonly PresetId[]): NewCategory | null {
  const name = typed.name.trim();
  return name ? { name, preset: typed.preset ?? presetNamed(name, missing, (p) => tr(PRESET_NAME[p])) } : null;
}

/** The usual ones there are to offer: none the budget has, and none that is called like one of its lines. */
export const toOffer = (lines: readonly { preset?: PresetId; name?: string }[], kind: string) => missingPresets(lines, kind, (p) => tr(PRESET_NAME[p]));

export const fullText = () => tr("A budget holds up to {n} categories. Change them under Edit.", { n: MAX_LINES });

export function NewCategoryButton({ onPress }: { onPress: () => void }) {
  return <Button variant="ghost" size="sm" label={tr("New category")} icon={<Icon icon={glyph("plus")} />} onClick={() => { haptic("tap"); onPress(); }} />;
}

/** The usual ones the budget doesn't have. `children` stands before them: the way to one of your own. */
export function UsualCategories({ missing, onPick, children }: { missing: readonly PresetId[]; onPick: (n: NewCategory) => void; children?: ReactNode }) {
  return (
    <IdeaRows label={tr("New category")}>
      {children}
      {missing.map((p) => <Button key={p} variant="secondary" label={tr(PRESET_NAME[p])} icon={<Icon icon={glyph(PRESET_ICON[p])} />} onClick={() => { haptic("tap"); onPick({ name: tr(PRESET_NAME[p]), preset: p }); }} />)}
    </IdeaRows>
  );
}

/** Its name, in the place of the categories there are; the x brings those back. */
export function NewCategoryField({ value, onChange, onClose, onEnter, lines, kind, note, end }: {
  value: NewCategory;
  onChange: (n: NewCategory) => void;
  onClose: () => void;
  /** Return on the keyboard. Without it Return only puts the keyboard away: the rest of the form may not be filled in yet. */
  onEnter?: () => void;
  lines: readonly { preset?: PresetId; name?: string }[];
  /** The space's kind: its usual ones come first. */
  kind: string;
  /** What happens with it, once it has a name. */
  note?: string;
  /** The button that adds it, where nothing else is saved with it. */
  end?: ReactNode;
}) {
  const missing = toOffer(lines, kind);
  const isBlank = !value.name.trim();
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="end">
        <TextInput label={tr("New category")} value={value.name} onChange={(name) => onChange({ name })} placeholder={tr("Name")} autoComplete="off" enterKeyHint="done" onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); if (onEnter) onEnter(); else e.currentTarget.blur(); }} width="100%" hasAutoFocus />
        {end && <span className="no-shrink">{end}</span>}
        <IconButton label={tr("Remove {card}", { card: tr("New category") })} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => { haptic("tap"); onClose(); }} />
      </HStack>
      {isBlank && missing.length > 0 && <UsualCategories missing={missing} onPick={onChange} />}
      {!isBlank && note && <Text type="supporting" color="secondary" role="status" textWrap="pretty">{note}</Text>}
    </VStack>
  );
}
