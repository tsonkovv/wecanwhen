"use client";
import { useState, type CSSProperties } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Swatch } from "@/components/app/BudgetChart";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BottomSheet } from "@/components/ui/Sheet";
import { categoryKey, OTHER_ID, type CategoryScore } from "@/lib/domain/budget";
import { costsIn, lineMonths, monthTotals } from "@/lib/domain/budgetInsights";
import { capital, list, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { tipDone } from "@/lib/tips";
import { CostRows } from "./CostRows";
import { MonthBars } from "./MonthBars";
import { SortCosts } from "./SortCosts";
import { monthName, readBudget, type BudgetRead } from "./read";
import "./budget-page.css";

/** What is left of a line, and what it usually comes to when that isn't simply its plan: the two things its meter can't say. */
const lineNote = (r: CategoryScore, fmt: (n: number) => string) => [
  !r.plannedMinor ? "" : r.spentMinor > r.plannedMinor ? tr("{amount} over", { amount: fmt(r.spentMinor - r.plannedMinor) }) : r.spentMinor < r.plannedMinor ? tr("{amount} left", { amount: fmt(r.plannedMinor - r.spentMinor) }) : "",
  r.usualMinor && Math.abs(r.usualMinor - r.plannedMinor) * 20 >= r.usualMinor ? tr("usually {amount}", { amount: fmt(r.usualMinor) }) : "",
].filter(Boolean).join(" · ");

/** Where it goes (WCW-223): the whole budget as one bar, then a row per line that opens to its costs and earlier months. */
export function BudgetLines({ b, now }: { b: BudgetRead; now: string }) {
  const add = useAdd();
  const [open, setOpen] = useState<string | null>(null);
  const { m, fmt, whole, hueOf, lineName } = b;
  if (!m || !m.rows.length) return null;
  const full = Math.max(m.budgetMinor, m.spentMinor, 1);
  const spent = m.rows.filter((r) => r.spentMinor > 0);
  const addTo = (id: string) => { haptic("tap"); const line = m.lines.find((c) => c.id === id); add("expense", { spaceId: b.sp.id, inSpace: true, category: line && categoryKey(line), stay: true }); };
  return (
    <Card padding={4} data-testid="budget-lines">
      <VStack gap={3}>
        <span className="budget-whole" role="img" aria-label={list([...spent.map((r) => `${lineName(r.id)} ${fmt(r.spentMinor)}`), ...(m.leftMinor > 0 ? [tr("{amount} left", { amount: fmt(m.leftMinor) })] : [])])}>
          {spent.map((r) => <span key={r.id} data-hue={hueOf(r.id)} style={{ "--part": r.spentMinor / full } as CSSProperties} />)}
        </span>
        <VStack gap={0} role="list" aria-label={tr("Where it goes")} className="budget-lines">
          {m.rows.map((r) => {
            const over = r.plannedMinor > 0 && r.spentMinor > r.plannedMinor;
            const name = lineName(r.id), note = lineNote(r, whole);
            const of = Math.max(r.plannedMinor, r.spentMinor, 1);
            return (
              <HStack key={r.id} role="listitem" gap={1} vAlign="center" className="budget-line" data-hue={hueOf(r.id)}>
                <button type="button" {...pressable} className="budget-line-open" aria-label={`${name}: ${fmt(r.spentMinor)}${r.plannedMinor ? ` / ${fmt(r.plannedMinor)}` : ""}${note ? `, ${note}` : ""}`} onClick={() => { haptic("tap"); tipDone("budget-line"); setOpen(r.id); }}>
                  <HStack gap={2} vAlign="center" justify="between" wrap="wrap" className="budget-line-top">
                    <HStack gap={2} vAlign="center" className="budget-line-name"><Swatch hue={hueOf(r.id)} /><Text weight="semibold">{name}</Text></HStack>
                    <Text weight="semibold" hasTabularNumbers className={`no-shrink${over ? " money-neg" : ""}`}>
                      <RollingNumber value={fmt(r.spentMinor)} />
                      {r.plannedMinor > 0 && <Text type="supporting" color="secondary" hasTabularNumbers>{` / ${fmt(r.plannedMinor)}`}</Text>}
                    </Text>
                  </HStack>
                  <span className={`budget-meter${over ? " is-over" : ""}`} aria-hidden><span style={{ inlineSize: `${(100 * r.spentMinor) / of}%` }} /></span>
                  {note && <Text type="supporting" color="secondary" hasTabularNumbers>{note}</Text>}
                </button>
                {!m.isPast && <IconButton label={tr("Add a cost to {name}", { name })} variant="ghost" size="md" icon={<Icon icon={glyph("plus")} />} onClick={() => addTo(r.id)} />}
              </HStack>
            );
          })}
        </VStack>
      </VStack>
      <BottomSheet isOpen={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} label={open ? lineName(open) : ""} padding={4} height="capped">
        {open && <LineSheet b={b} id={open} now={now} onAdd={() => { const id = open; setOpen(null); addTo(id); }} />}
      </BottomSheet>
    </Card>
  );
}

/** One line of the budget: its months side by side and what was bought in the one you tap. */
function LineSheet({ b, id, now, onAdd }: { b: BudgetRead; id: string; now: string; onAdd: () => void }) {
  const [month, setMonth] = useState(b.m!.month);
  const { costs, currency, fmt, whole, hueOf, lineName } = b;
  const lines = b.m!.lines;
  const name = lineName(id);
  const row = readBudget(b.s, b.sp, month).m?.rows.find((r) => r.id === id);
  const planned = lines.find((c) => c.id === id)?.plannedMinor ?? 0;
  const months = monthTotals(costs, currency, now).map((t) => t.month);
  const totals = lineMonths(costs, currency, lines, id, months);
  const bought = costsIn(costs, currency, month, { lines, id });
  const spent = bought.reduce((n, e) => n + e.totalMinor, 0);
  const note = row ? lineNote(row, whole) : "";
  return (
    <VStack gap={4}>
      <VStack gap={0.5}>
        <HStack gap={2} vAlign="center"><Swatch hue={hueOf(id)} /><Heading level={2}>{name}</Heading></HStack>
        <Text color="secondary" hasTabularNumbers textWrap="pretty" aria-live="polite">{capital(planned ? tr("{month}: spent {spent} of {plan}", { month: monthName(month), spent: fmt(spent), plan: fmt(planned) }) : tr("{month}: spent {spent}", { month: monthName(month), spent: fmt(spent) }))}</Text>
        {note && <Text type="supporting" color="secondary" hasTabularNumbers>{note}</Text>}
      </VStack>
      {months.length > 1 && (
        <MonthBars bars={months.map((x, i) => ({ month: x, minor: totals[i] }))} shown={month} running={now} planMinor={planned} hue={hueOf(id)} fmt={whole} onShow={(x) => { haptic("tap"); setMonth(x); }} label={tr("Month by month")} />
      )}
      {month === now && <Button variant="primary" size="lg" width="100%" label={id === OTHER_ID ? tr("Add a cost") : tr("Add a cost to {name}", { name })} icon={<Icon icon={glyph("plus")} />} onClick={onAdd} />}
      {id === OTHER_ID && lines.length > 0 ? <SortCosts key={month} b={b} costs={bought} /> : bought.length > 0 ? <CostRows b={b} costs={bought} label={tr("Costs")} /> : <Text color="secondary">{month === now ? tr("Nothing spent yet this month.") : tr("Nothing spent that month.")}</Text>}
    </VStack>
  );
}
