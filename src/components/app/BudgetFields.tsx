"use client";
/**
 * The monthly budget as lines you can add, rename and remove (WCW-082): rent,
 * bills, groceries… each with its own amount, or one total when there are no
 * lines. Used by the budget card's editor and by space setup ("What goes into
 * it each month?"). Controlled: the parent holds the draft, so whatever shows
 * the budget can redraw live while it is typed.
 */
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { ChipRow } from "@/components/app/add/Chips";
import { PRESET_NAME, PRESETS, suggestedPresets, type BudgetCategory, type PresetId } from "@/lib/domain/budget";
import { formatMoney, parseAmountMinor, type Currency } from "@/lib/domain/money";
import type { IconName } from "@/components/Icon";
import "./budget.css";

export interface DraftLine { id: string; name: string; amount: string; preset?: PresetId }
export interface BudgetDraft { lines: DraftLine[]; total: string }

export const PRESET_ICON: Record<PresetId, IconName> = { rent: "home", bills: "bolt", groceries: "cart", eating: "utensils", transport: "car", kids: "heart", fun: "star" };

export type Hue = "blue" | "orange" | "aqua" | "yellow" | "magenta" | "green" | "violet" | "red";
const HUES: Hue[] = ["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red"];
const PRESET_HUE: Record<PresetId, Hue> = { rent: "blue", bills: "orange", groceries: "aqua", eating: "yellow", transport: "magenta", kids: "green", fun: "violet" };

/**
 * Colour per category that stays with the category, not its place: presets keep
 * theirs, your own lines take what's free (red first) in the order they were added.
 */
export function hues(cats: readonly { id: string; preset?: PresetId }[]): Map<string, Hue> {
  const out = new Map<string, Hue>();
  for (const c of cats) if (c.preset) out.set(c.id, PRESET_HUE[c.preset]);
  const free = ["red" as Hue, ...HUES.filter((h) => h !== "red")].filter((h) => ![...out.values()].includes(h));
  for (const c of cats) if (!out.has(c.id)) out.set(c.id, free.shift() ?? "red");
  return out;
}

/** The most lines a budget holds: the chart's eight colours (an extra line folds into Other). */
export const MAX_LINES = 8;

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `c${Date.now()}${Math.random().toString(36).slice(2, 7)}`);
const shown = (minor: number) => (minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));

export function draftFrom(cats: readonly BudgetCategory[] | undefined, monthlyMinor: number): BudgetDraft {
  return {
    lines: (cats ?? []).map((c) => ({ id: c.id, name: c.name, amount: c.plannedMinor ? shown(c.plannedMinor) : "", ...(c.preset ? { preset: c.preset } : {}) })),
    total: !cats?.length && monthlyMinor ? shown(monthlyMinor) : "",
  };
}

/** Lines for a new space: the usual ones for its kind, amounts empty. */
export function startingDraft(kind: string): BudgetDraft {
  return { lines: suggestedPresets(kind).map((p) => ({ id: newId(), name: PRESET_NAME[p], amount: "", preset: p })), total: "" };
}

export type ReadDraft =
  | { ok: true; monthlyMinor: number; categories: BudgetCategory[] }
  | { ok: false; badLine?: string; badTotal?: boolean };

/** What the draft says, or which field can't be read. Empty amounts count as 0. */
export function readDraft(d: BudgetDraft): ReadDraft {
  if (d.lines.length) {
    const categories: BudgetCategory[] = [];
    for (const l of d.lines) {
      const v = l.amount.trim() ? parseAmountMinor(l.amount) : 0;
      if (v === null) return { ok: false, badLine: l.id };
      if (l.name.trim()) categories.push({ id: l.id, name: l.name.trim(), plannedMinor: v, ...(l.preset ? { preset: l.preset } : {}) });
    }
    return { ok: true, monthlyMinor: categories.reduce((n, c) => n + c.plannedMinor, 0), categories };
  }
  const v = d.total.trim() ? parseAmountMinor(d.total) : 0;
  return v === null ? { ok: false, badTotal: true } : { ok: true, monthlyMinor: v, categories: [] };
}

/**
 * One thin bar split by category. Spent mode: each fill is what a category cost
 * so far, against the budget (or what was spent, when over). Plan mode, while
 * editing: each fill is that line's share of the plan, so it moves as you type.
 */
export function SplitBar({ parts, scaleMinor, over, label }: { parts: { id: string; minor: number; hue: Hue | "other" }[]; scaleMinor: number; over: boolean; label: string }) {
  const shown = parts.filter((p) => p.minor > 0);
  return (
    <span className={`budget-split${over ? " is-over" : ""}`} role="img" aria-label={label}>
      {shown.map((p, i) => (
        <span
          key={p.id}
          className={`budget-seg${i === shown.length - 1 ? " is-last" : ""}`}
          data-hue={p.hue}
          style={{ inlineSize: `${(100 * p.minor) / (scaleMinor || 1)}%` }}
        />
      ))}
    </span>
  );
}

export function BudgetFields({ value, onChange, currency, people, kind, autoFocus = false, hasBar = false }: {
  value: BudgetDraft;
  onChange: (d: BudgetDraft) => void;
  currency: Currency;
  /** How many share it: shows "your part" beside the total. */
  people: number;
  kind: string;
  autoFocus?: boolean;
  /** Draws the plan as a split bar under the lines (setup, where no card shows it). */
  hasBar?: boolean;
}) {
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, typeof navigator !== "undefined" ? navigator.language : "en");
  const read = readDraft(value);
  const has = (p: PresetId) => value.lines.some((l) => l.preset === p);
  const presets = [...suggestedPresets(kind), ...PRESETS.filter((p) => !suggestedPresets(kind).includes(p))];
  const setLine = (id: string, patch: Partial<DraftLine>) => onChange({ ...value, lines: value.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const full = value.lines.length >= MAX_LINES;
  const togglePreset = (p: PresetId, on: boolean) => {
    if (on && !has(p) && !full) onChange({ ...value, lines: [...value.lines, { id: newId(), name: PRESET_NAME[p], amount: "", preset: p }] });
    if (!on) onChange({ ...value, lines: value.lines.filter((l) => l.preset !== p) });
  };

  const hue = hues(value.lines);

  return (
    <VStack gap={3} className="budget-fields">
      <ChipRow
        label="What goes into it"
        isLabelShown
        isMulti
        chips={presets.map((p) => ({ value: p, label: PRESET_NAME[p], icon: <Icon icon={glyph(PRESET_ICON[p])} /> }))}
        isPressed={(v) => has(v as PresetId)}
        onPress={(v, on) => togglePreset(v as PresetId, on)}
      />
      {value.lines.length === 0 ? (
        <TextInput
          label={`Each month, in total (${currency})`}
          value={value.total}
          onChange={(v) => onChange({ ...value, total: v })}
          inputMode="decimal"
          placeholder="9 500"
          autoComplete="off"
          hasAutoFocus={autoFocus}
          status={!read.ok && read.badTotal ? { type: "error", message: "Enter an amount like 9500 or 9 500,00." } : undefined}
        />
      ) : (
        <VStack gap={2}>
          {value.lines.map((l, i) => (
            <HStack key={l.id} gap={2} vAlign="end">
              <span className="budget-swatch is-field" data-hue={hue.get(l.id)} aria-hidden />
              <TextInput label="Name" isLabelHidden={i > 0} value={l.name} onChange={(v) => setLine(l.id, { name: v })} autoComplete="off" width="100%" placeholder="Name" />
              <span className="no-shrink">
                <TextInput
                  label={`Amount (${currency})`}
                  isLabelHidden={i > 0}
                  value={l.amount}
                  onChange={(v) => setLine(l.id, { amount: v })}
                  inputMode="decimal"
                  placeholder="0"
                  autoComplete="off"
                  width={104}
                  hasAutoFocus={autoFocus && i === 0}
                  status={!read.ok && read.badLine === l.id ? { type: "error", message: "Like 1 500" } : undefined}
                />
              </span>
              <IconButton label={`Remove ${l.name || "line"}`} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => onChange({ ...value, lines: value.lines.filter((x) => x.id !== l.id) })} />
            </HStack>
          ))}
        </VStack>
      )}
      {hasBar && read.ok && read.monthlyMinor > 0 && read.categories.length > 0 && (
        <SplitBar
          parts={read.categories.map((c) => ({ id: c.id, minor: c.plannedMinor, hue: hue.get(c.id) ?? "red" }))}
          scaleMinor={read.monthlyMinor}
          over={false}
          label={`Plan: ${read.categories.map((c) => `${c.name} ${fmt(c.plannedMinor)}`).join(", ")}`}
        />
      )}
      <HStack gap={2} wrap="wrap" vAlign="center" justify="between">
        {!full && <Button variant="ghost" label="Add your own" icon={<Icon icon={glyph("plus")} />} onClick={() => onChange({ ...value, lines: [...value.lines, { id: newId(), name: "", amount: "" }] })} />}
        {read.ok && read.monthlyMinor > 0 && (
          <Text hasTabularNumbers aria-live="polite">
            <span key={read.monthlyMinor} className="budget-tick">
              {fmt(read.monthlyMinor)} a month{people > 1 ? ` · your part about ${fmt(Math.round(read.monthlyMinor / people))}` : ""}
            </span>
          </Text>
        )}
      </HStack>
    </VStack>
  );
}
