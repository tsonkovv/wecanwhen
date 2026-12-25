"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { PaidByRow, WhenRow } from "@/components/app/add/CostParts";
import { Swatch } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";
import { useUndoToast } from "@/components/ui/kit";
import { withMark } from "@/components/ui/MomentMark";
import { SheetHead } from "@/components/ui/SheetHead";
import { todayISO } from "@/lib/dates";
import { categoryKey, monthOf } from "@/lib/domain/budget";
import { parseAmountMinor, splitEqually } from "@/lib/domain/money";
import { tr, trn } from "@/lib/i18n";
import { momentFeel } from "@/lib/moments";
import { actions, ME } from "@/lib/store";
import { monthName, readBudget, type BudgetRead } from "./read";
import "./budget-page.css";

/** Costs in several categories in one go (WCW-227): an amount a row, each a cost of its own. Right after a first budget it asks what the month has cost already. */
export function AddSeveral({ b, isOpen, isFirst = false, onClose }: { b: BudgetRead; isOpen: boolean; isFirst?: boolean; onClose: () => void }) {
  const title = isFirst ? tr("Already spent some of it?") : tr("Add to several categories");
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(open) => !open && onClose()} label={title} height="capped" padding={4}>
      {isOpen && <Several b={b} title={title} isFirst={isFirst} onClose={onClose} />}
    </FormSheet>
  );
}

function Several({ b, title, isFirst, onClose }: { b: BudgetRead; title: string; isFirst: boolean; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [paidBy, setPaidBy] = useState(ME);
  const [day, setDay] = useState(todayISO);
  const undo = useUndoToast();
  const { s, sp, currency, fmt } = b;
  const m = readBudget(s, sp, monthOf(day)).m;
  const isShared = sp.members.length > 1;
  const rows = (b.saved?.categories ?? []).map((line) => ({ line, minor: amounts[line.id]?.trim() ? parseAmountMinor(amounts[line.id]) : 0, spent: m?.rows.find((r) => r.id === line.id)?.spentMinor ?? 0 }));
  const filled = rows.flatMap((r) => (r.minor ? [{ line: r.line, minor: r.minor }] : []));
  const total = fmt(filled.reduce((n, r) => n + r.minor, 0));
  const save = () => {
    if (!filled.length || rows.some((r) => r.minor === null)) return; // the row says what can't be read
    const ids = actions.addExpenses(filled.map(({ line, minor }) => ({
      spaceId: sp.id, title: line.name, category: categoryKey(line), paidBy, currency, totalMinor: minor, date: day,
      shares: splitEqually(minor, sp.members.map((x) => x.id)),
    })));
    momentFeel("expense");
    onClose();
    undo(withMark("expense", trn(ids.length, "{n} cost added, {total}", "{n} costs added, {total}", { total })), () => actions.deleteExpenses(ids));
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <VStack gap={5}>
        <SheetHead title={title} onClose={onClose}>
          <Text color="secondary" textWrap="pretty">
            {isFirst ? (isShared ? tr("Put in what {month} has cost so far. Each amount is shared equally.", { month: monthName(monthOf(day)) }) : tr("Put in what {month} has cost so far. Leave the rest empty.", { month: monthName(monthOf(day)) }))
              : isShared ? tr("Each amount becomes a cost of its own, shared equally.") : tr("Each amount becomes a cost of its own.")}
          </Text>
        </SheetHead>
        <VStack gap={3}>
          {rows.map(({ line, minor, spent }) => {
            const now = spent + (minor ?? 0), full = Math.max(line.plannedMinor, now, 1);
            const isOver = line.plannedMinor > 0 && now > line.plannedMinor;
            return (
              <HStack key={line.id} gap={3} vAlign="center" data-hue={b.hueOf(line.id)}>
                <VStack gap={1} className="several-what">
                  <HStack gap={2} vAlign="center" className="budget-line-name"><Swatch hue={b.hueOf(line.id)} /><Text weight="semibold">{line.name}</Text></HStack>
                  <Text type="supporting" color={isOver ? "inherit" : "secondary"} className={isOver ? "money-neg" : undefined} hasTabularNumbers>{line.plannedMinor ? tr("{spent} of {plan}", { spent: fmt(now), plan: fmt(line.plannedMinor) }) : fmt(now)}</Text>
                  <span className={`budget-meter several-meter${isOver ? " is-over" : ""}`} aria-hidden>
                    <span style={{ inlineSize: `${(100 * spent) / full}%` }} />
                    <span style={{ inlineSize: `${(100 * (minor ?? 0)) / full}%` }} />
                  </span>
                </VStack>
                <span className="no-shrink">
                  <TextInput
                    label={tr("Amount for {name}", { name: line.name })}
                    isLabelHidden
                    value={amounts[line.id] ?? ""}
                    onChange={(v) => setAmounts((x) => ({ ...x, [line.id]: v }))}
                    inputMode="decimal"
                    enterKeyHint="next"
                    placeholder="0"
                    autoComplete="off"
                    width={112}
                    status={minor === null ? { type: "error", message: tr("Like 12,50") } : undefined}
                  />
                </span>
              </HStack>
            );
          })}
        </VStack>
        {isShared && <PaidByRow s={s} sp={sp} value={paidBy} onChange={setPaidBy} />}
        <WhenRow day={day} onChange={setDay} />
        <VStack gap={2}>
          <Button type="submit" variant="primary" size="lg" width="100%" label={filled.length ? trn(filled.length, "Add {n} cost, {total}", "Add {n} costs, {total}", { total }) : tr("Add costs")} isDisabled={!filled.length || rows.some((r) => r.minor === null)} />
          {isFirst && <Button variant="ghost" size="lg" width="100%" label={tr("Not now")} onClick={onClose} />}
        </VStack>
      </VStack>
    </form>
  );
}
