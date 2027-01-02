"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { ChipRow, IdeaRows } from "@/components/app/add/Chips";
import { Swatch } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";
import { SheetHead } from "@/components/ui/SheetHead";
import { categoryKey, lineByKey, type SpendGoal } from "@/lib/domain/budget";
import { goalIdeas, goalStarts, withGoal, type GoalIdea } from "@/lib/domain/budgetGoals";
import { amountText, parseAmountMinor } from "@/lib/domain/money";
import { msg } from "@/lib/i18n/msg";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { actions, uid } from "@/lib/store";
import { MonthBars } from "./MonthBars";
import { readGoals, type BudgetRead } from "./read";
import { goalPast } from "./words";
import "./budget-page.css";

const IDEA: Record<GoalIdea["kind"], string> = { less: msg("A little less"), usual: msg("As usual"), plan: msg("As planned"), best: msg("Your best month") };
/** The whole month among the chips; a category's own key can't be this. */
const MONTH = "*";

/** A new spend goal, or a change to one (WCW-227). While you pick the amount, the months so far show who would have kept it. */
export function GoalForm({ b, goal, isOpen, onClose, onSaved }: { b: BudgetRead; goal?: SpendGoal; isOpen: boolean; onClose: () => void; onSaved: (id: string) => void }) {
  const title = goal ? tr("Change the goal") : tr("New spend goal");
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(open) => !open && onClose()} label={title} height="capped" padding={4}>
      {isOpen && <Fields b={b} goal={goal} title={title} onClose={onClose} onSaved={onSaved} />}
    </FormSheet>
  );
}

function Fields({ b, goal, title, onClose, onSaved }: { b: BudgetRead; goal?: SpendGoal; title: string; onClose: () => void; onSaved: (id: string) => void }) {
  const { m, sp, saved, costs, currency, fmt, whole } = b;
  const goals = saved?.goals ?? [], lines = m?.lines ?? [];
  const goalOn = (line?: string) => goals.find((g) => g.line === line);
  // Starts where a goal would help most, else on the first thing that has none.
  const [line, setLine] = useState<string | undefined>(() => (goal ? goal.line : (m && goalStarts({ costs, currency, m, goals })[0]?.line) ?? (goalOn() ? lines.map(categoryKey).find((key) => !goalOn(key)) : undefined)));
  const was = goal ?? goalOn(line);
  const [amount, setAmount] = useState(was ? amountText(was.capMinor) : "");
  const [month, setMonth] = useState(m?.month ?? "");
  if (!m) return null;
  const typed = amount.trim() ? parseAmountMinor(amount) : 0;
  const capMinor = typed ?? 0;
  const pick = (value: string) => {
    const next = value === MONTH ? undefined : value;
    if (next === line) return;
    const its = goalOn(next);
    setLine(next);
    setAmount(its ? amountText(its.capMinor) : "");
  };
  // The months are the same whatever the amount; without one the goal is only a stand-in.
  const g = readGoals(b, [{ id: "draft", ...(line ? { line } : {}), capMinor: capMinor || 1 }])[0];
  if (!g) return null;
  const finished = g.months.filter((x) => x.month < m.month && x.hasCosts);
  const ideas = goalIdeas({ usualMinor: g.usualMinor, planMinor: lineByKey(line, lines)?.plannedMinor ?? m.budgetMinor, pastMinor: finished.map((x) => x.minor) });
  const save = () => {
    if (!capMinor) return;
    const id = was?.id ?? uid();
    actions.setGoals(sp.id, withGoal(goals, { id, ...(line ? { line } : {}), capMinor }, lines));
    haptic("success");
    onClose();
    onSaved(id);
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
      <VStack gap={5}>
        <SheetHead title={title} onClose={onClose}>
          <Text color="secondary" textWrap="pretty">{goal ? lineByKey(line, lines)?.name ?? tr("Whole month") : tr("An amount to stay under each month.")}</Text>
        </SheetHead>
        {!goal && lines.length > 0 && (
          <ChipRow
            label={tr("Goal for")}
            isLabelShown
            chips={[{ value: MONTH, label: tr("Whole month"), icon: <span className="budget-swatch is-month" aria-hidden /> }, ...lines.map((c) => ({ value: categoryKey(c), label: c.name, icon: <Swatch hue={b.hueOf(c.id)} /> }))]}
            isPressed={(v) => v === (line ?? MONTH)}
            onPress={pick}
          />
        )}
        <VStack gap={2}>
          <TextInput label={tr("Stay under ({currency})", { currency })} value={amount} onChange={setAmount} inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder="0" status={typed === null ? { type: "error", message: tr("Like 1 500") } : undefined} />
          <IdeaRows label={tr("Ideas")}>
            {ideas.map((x) => <Button key={x.kind} variant="secondary" size="md" label={`${tr(IDEA[x.kind])} ${fmt(x.minor)}`} onClick={() => { haptic("select"); setAmount(amountText(x.minor)); }} />)}
          </IdeaRows>
        </VStack>
        {finished.length > 0 && (
          <VStack gap={2}>
            <Text weight="semibold" hasTabularNumbers textWrap="pretty" aria-live="polite">{capMinor ? goalPast(g, m.month) : tr("How the months so far went")}</Text>
            <MonthBars bars={g.months} shown={month} running={m.month} planMinor={capMinor} isLimit fmt={whole} onShow={(x) => { haptic("tap"); setMonth(x); }} label={tr("Month by month")} />
          </VStack>
        )}
        <Button type="submit" variant="primary" size="lg" width="100%" label={was ? tr("Save goal") : tr("Set goal")} isDisabled={!capMinor} />
      </VStack>
    </form>
  );
}
