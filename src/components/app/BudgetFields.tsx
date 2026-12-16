"use client";
/**
 * The monthly budget as lines (WCW-082, redo WCW-087): rent, bills, groceries…
 * each with its own amount, adding up to the month. A ring at the top redraws
 * as you type, with the total and your part in its middle. Used by the budget
 * sheet and by space setup. Controlled: the parent holds the draft.
 */
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { PRESET_NAME, PRESETS, suggestedPresets, type BudgetCategory, type PresetId } from "@/lib/domain/budget";
import { formatMoney, parseAmountMinor, type Currency } from "@/lib/domain/money";
import { haptic } from "@/lib/prefs";
import type { IconName } from "@/components/Icon";
import { BudgetRing, hues } from "./BudgetChart";
import { tr } from "@/lib/i18n";

export interface DraftLine { id: string; name: string; amount: string; preset?: PresetId }
export interface BudgetDraft { lines: DraftLine[] }

export const PRESET_ICON: Record<PresetId, IconName> = { rent: "home", bills: "bolt", groceries: "cart", eating: "utensils", transport: "car", kids: "heart", fun: "star" };

/** The most lines a budget holds: the chart's eight colours. */
export const MAX_LINES = 8;

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `c${Date.now()}${Math.random().toString(36).slice(2, 7)}`);
const shown = (minor: number) => (minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2));

/** A saved budget as lines; a budget saved as one number becomes one line you can split up. */
export function draftFrom(cats: readonly BudgetCategory[] | undefined, monthlyMinor: number, kind: string): BudgetDraft {
  if (cats?.length) return { lines: cats.map((c) => ({ id: c.id, name: c.name, amount: c.plannedMinor ? shown(c.plannedMinor) : "", ...(c.preset ? { preset: c.preset } : {}) })) };
  if (monthlyMinor) return { lines: [{ id: newId(), name: tr("Shared costs"), amount: shown(monthlyMinor) }] };
  return startingDraft(kind);
}

/** Lines for a new budget: the usual ones for the space's kind, amounts empty. */
export function startingDraft(kind: string): BudgetDraft {
  return { lines: suggestedPresets(kind).map((p) => ({ id: newId(), name: tr(PRESET_NAME[p]), amount: "", preset: p })) };
}

export type ReadDraft =
  | { ok: true; monthlyMinor: number; categories: BudgetCategory[] }
  | { ok: false; badLine: string };

/** What the draft says, or which line's amount can't be read. Empty amounts count as 0; unnamed lines are left out. */
export function readDraft(d: BudgetDraft): ReadDraft {
  const categories: BudgetCategory[] = [];
  for (const l of d.lines) {
    const v = l.amount.trim() ? parseAmountMinor(l.amount) : 0;
    if (v === null) return { ok: false, badLine: l.id };
    if (l.name.trim()) categories.push({ id: l.id, name: l.name.trim(), plannedMinor: v, ...(l.preset ? { preset: l.preset } : {}) });
  }
  return { ok: true, monthlyMinor: categories.reduce((n, c) => n + c.plannedMinor, 0), categories };
}

export function BudgetFields({ value, onChange, currency, people, kind, autoFocus = false, ringSize = 112 }: {
  value: BudgetDraft;
  onChange: (d: BudgetDraft) => void;
  currency: Currency;
  /** How many share it: "your part" is the total split evenly. */
  people: number;
  kind: string;
  autoFocus?: boolean;
  ringSize?: number;
}) {
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, typeof navigator !== "undefined" ? navigator.language : "en");
  const read = readDraft(value);
  const hue = hues(value.lines);
  const missing = [...suggestedPresets(kind), ...PRESETS.filter((p) => !suggestedPresets(kind).includes(p))].filter((p) => !value.lines.some((l) => l.preset === p));
  const full = value.lines.length >= MAX_LINES;
  const setLine = (id: string, patch: Partial<DraftLine>) => onChange({ lines: value.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const addLine = (line: DraftLine) => { haptic("tap"); onChange({ lines: [...value.lines, line] }); };
  const total = read.ok ? read.monthlyMinor : null;
  const amountOf = (l: DraftLine) => (l.amount.trim() ? parseAmountMinor(l.amount) ?? 0 : 0);

  return (
    <VStack gap={4}>
      <HStack gap={4} vAlign="center">
        <BudgetRing
          size={ringSize}
          scaleMinor={value.lines.reduce((n, l) => n + amountOf(l), 0)}
          parts={value.lines.map((l) => ({ id: l.id, minor: amountOf(l), hue: hue.get(l.id) ?? "red" }))}
          label={tr("Plan: {lines}", { lines: value.lines.map((l) => `${l.name || tr("line")} ${fmt(amountOf(l))}`).join(", ") })}
        />
        <VStack gap={0.5}>
          <Text type="label" color="secondary">{tr("Each month")}</Text>
          <Text type="display-3" weight="bold" hasTabularNumbers aria-live="polite">
            <span key={total ?? -1} className="budget-tick">{total === null ? "…" : fmt(total)}</span>
          </Text>
          {people > 1 && total !== null && total > 0 && (
            <Text color="secondary" hasTabularNumbers>
              {tr("Your part")} <span key={total} className="budget-tick">{fmt(Math.round(total / people))}</span>
            </Text>
          )}
        </VStack>
      </HStack>

      <VStack gap={2}>
        {value.lines.map((l, i) => (
          <HStack key={l.id} gap={2} vAlign="end">
            <span className="budget-swatch is-field" data-hue={hue.get(l.id)} aria-hidden />
            <TextInput label={tr("Name")} isLabelHidden={i > 0} value={l.name} onChange={(v) => setLine(l.id, { name: v })} autoComplete="off" width="100%" placeholder={tr("What for")} />
            <span className="no-shrink">
              <TextInput
                label={tr("Amount ({currency})", { currency })}
                isLabelHidden={i > 0}
                value={l.amount}
                onChange={(v) => setLine(l.id, { amount: v })}
                inputMode="decimal"
                enterKeyHint="next"
                placeholder={tr("Amount")}
                autoComplete="off"
                width={104}
                hasAutoFocus={autoFocus && i === 0}
                status={!read.ok && read.badLine === l.id ? { type: "error", message: tr("Like 1 500") } : undefined}
              />
            </span>
            <IconButton label={tr("Remove {card}", { card: l.name || tr("line") })} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => onChange({ lines: value.lines.filter((x) => x.id !== l.id) })} />
          </HStack>
        ))}
        {value.lines.length === 0 && <Text color="secondary">{tr("Add what you share: rent, bills, the weekly shop.")}</Text>}
      </VStack>

      {!full && (
        <VStack gap={2}>
          <Text type="label" color="secondary">{tr("Add")}</Text>
          <HStack gap={2} wrap="wrap">
            {missing.map((p) => (
              <Button
                key={p}
                variant="secondary"
                label={tr(PRESET_NAME[p])}
                icon={<Icon icon={glyph(PRESET_ICON[p])} />}
                onClick={() => addLine({ id: newId(), name: tr(PRESET_NAME[p]), amount: "", preset: p })}
              />
            ))}
            <Button variant="ghost" label={tr("Your own")} icon={<Icon icon={glyph("plus")} />} onClick={() => addLine({ id: newId(), name: "", amount: "" })} />
          </HStack>
        </VStack>
      )}
    </VStack>
  );
}
