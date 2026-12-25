"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { PaidByRow, WhenRow } from "@/components/app/add/CostParts";
import { fullText, readNew, toOffer, UsualCategories } from "@/components/app/add/NewCategory";
import { hues, Swatch } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { withMark } from "@/components/ui/MomentMark";
import { SheetHead } from "@/components/ui/SheetHead";
import { useSyncStatus } from "@/lib/cloud/sync";
import { todayISO } from "@/lib/dates";
import { splitBetween } from "@/lib/domain/costs";
import { categoryKey, MAX_LINES, missingPresets, monthOf, sameLine, type NewLine } from "@/lib/domain/budget";
import { parseAmountMinor, splitEqually } from "@/lib/domain/money";
import { tr, trn } from "@/lib/i18n";
import { momentFeel } from "@/lib/moments";
import { haptic } from "@/lib/prefs";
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

/** A category that isn't in the budget yet (WCW-244): one of the usual ones, or one in your own words. It goes in when the costs are added, not before. */
interface Fresh extends NewLine { amount: string }
const minorOf = (amount: string | undefined) => (amount?.trim() ? parseAmountMinor(amount) : 0);
const fieldOf = (id: string, what: "name" | "amount") => `new-category-${id}-${what}`;
const goTo = (id: string, what: "name" | "amount") => document.getElementById(fieldOf(id, what))?.focus();

function Several({ b, title, isFirst, onClose }: { b: BudgetRead; title: string; isFirst: boolean; onClose: () => void }) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [fresh, setFresh] = useState<Fresh[]>([]);
  const [isRefused, setRefused] = useState(false);
  const [paidBy, setPaidBy] = useState(ME);
  const [day, setDay] = useState(todayISO);
  const undo = useUndoToast();
  const { onlyHere } = useSyncStatus();
  const { s, sp, currency, fmt } = b;
  const m = readBudget(s, sp, monthOf(day)).m;
  const isShared = sp.members.length > 1;
  const lines = b.saved?.categories ?? [];
  const rows = lines.map((line) => ({ line, minor: minorOf(amounts[line.id]), spent: m?.rows.find((r) => r.id === line.id)?.spentMinor ?? 0 }));

  const missing = missingPresets([...lines, ...fresh], sp.kind); // a usual one that is typed out is that one
  const hue = hues([...lines, ...fresh]);
  const mine = fresh.map((f) => {
    const minor = minorOf(f.amount), asked = readNew(f, missing);
    const problem = !asked ? (minor ? tr("Give the category a name.") : "") : !minor && sameLine(asked, lines) ? tr("The budget has this one already.") : "";
    return { ...f, asked, minor, problem, called: asked?.name || tr("New category") };
  });
  const named = mine.flatMap(({ asked, minor }) => (asked ? [{ asked, minor }] : []));
  const change = (id: string, patch: Partial<Fresh>) => setFresh((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const start = (more: Partial<Fresh>) => setFresh((xs) => [...xs, { id: `${(Number(xs.at(-1)?.id) || 0) + 1}`, name: "", amount: "", ...more }]);
  const startOwn = () => { haptic("tap"); const blank = mine.find((f) => !f.asked); if (blank) goTo(blank.id, "name"); else start({}); };

  const typed = [...rows, ...mine].map((r) => r.minor);
  const isUnread = typed.includes(null); // the row says what can't be read
  const count = typed.filter(Boolean).length;
  const total = fmt(typed.reduce<number>((n, minor) => n + (minor ?? 0), 0));
  const save = () => {
    if (isUnread || !(count || named.length)) return;
    const stuck = mine.find((f) => f.problem);
    if (stuck) { setRefused(true); goTo(stuck.id, "name"); return; }
    const { keys, added } = actions.addCategories(sp.id, named.map((n) => n.asked));
    const costs = [...rows.map(({ line, minor }) => ({ title: line.name, category: categoryKey(line), minor })), ...named.map(({ asked, minor }, i) => ({ title: asked.name, category: keys[i] ?? undefined, minor }))];
    const ids = actions.addExpenses(costs.flatMap(({ title, category, minor }) => (minor ? [{
      spaceId: sp.id, title, category, paidBy, currency, totalMinor: minor, date: day,
      shares: splitEqually(minor, splitBetween(sp.members, ME, onlyHere)),
    }] : [])));
    if (ids.length) momentFeel("expense"); else haptic("success");
    onClose();
    undo(ids.length ? withMark("expense", trn(ids.length, "{n} cost added, {total}", "{n} costs added, {total}", { total })) : trn(added.length, "{n} category added", "{n} categories added"), () => { actions.deleteExpenses(ids); actions.removeCategories(sp.id, added); });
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
          {mine.map((f) => (
            <HStack key={f.id} gap={3} vAlign="start" role="group" aria-label={f.called} className="quick-chip">
              <HStack gap={2} vAlign="center" className="several-what">
                <Swatch hue={hue.get(f.id)} />
                {f.preset ? <Text weight="semibold" className="several-what">{f.name}</Text> : (
                  <TextInput
                    id={fieldOf(f.id, "name")}
                    label={tr("Name")}
                    isLabelHidden
                    value={f.name}
                    onChange={(v) => change(f.id, { name: v })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); goTo(f.id, "amount"); } }}
                    enterKeyHint="next"
                    placeholder={tr("Name")}
                    autoComplete="off"
                    width="100%"
                    hasAutoFocus
                    status={isRefused && f.problem ? { type: "error", message: f.problem } : undefined}
                  />
                )}
                <IconButton label={tr("Remove {card}", { card: f.called })} variant="ghost" icon={<Icon icon={glyph("x")} />} onClick={() => setFresh((xs) => xs.filter((x) => x.id !== f.id))} />
              </HStack>
              <span className="no-shrink">
                <TextInput
                  id={fieldOf(f.id, "amount")}
                  label={tr("Amount for {name}", { name: f.called })}
                  isLabelHidden
                  value={f.amount}
                  onChange={(v) => change(f.id, { amount: v })}
                  inputMode="decimal"
                  enterKeyHint="next"
                  placeholder="0"
                  autoComplete="off"
                  width={112}
                  hasAutoFocus={!!f.preset}
                  status={f.minor === null ? { type: "error", message: tr("Like 12,50") } : undefined}
                />
              </span>
            </HStack>
          ))}
        </VStack>
        {lines.length + fresh.length < MAX_LINES ? (
          <VStack gap={2}>
            <Text type="label">{tr("New category")}</Text>
            <UsualCategories missing={toOffer([...lines, ...fresh], sp.kind)} onPick={start}>
              <Button variant="secondary" label={tr("Your own")} icon={<Icon icon={glyph("plus")} />} onClick={startOwn} />
            </UsualCategories>
          </VStack>
        ) : <Text type="supporting" color="secondary" textWrap="pretty">{fullText()}</Text>}
        {isShared && <PaidByRow s={s} sp={sp} value={paidBy} onChange={setPaidBy} />}
        <WhenRow day={day} onChange={setDay} />
        <VStack gap={2}>
          <Button type="submit" variant="primary" size="lg" width="100%" label={count ? trn(count, "Add {n} cost, {total}", "Add {n} costs, {total}", { total }) : named.length ? trn(named.length, "Add {n} category", "Add {n} categories") : tr("Add costs")} isDisabled={isUnread || !(count || named.length)} />
          {isFirst && <Button variant="ghost" size="lg" width="100%" label={tr("Not now")} onClick={onClose} />}
        </VStack>
      </VStack>
    </form>
  );
}
