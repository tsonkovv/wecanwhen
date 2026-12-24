"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { Swatch } from "@/components/app/BudgetChart";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BottomSheet } from "@/components/ui/Sheet";
import { lineByKey, type SpendGoal } from "@/lib/domain/budget";
import { goalStarts, usualDaily, withGoal, type GoalScore } from "@/lib/domain/budgetGoals";
import { costsIn, spendDays } from "@/lib/domain/budgetInsights";
import { capital, tr } from "@/lib/i18n";
import { useShowJustAdded } from "@/lib/justAdded";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import { actions, uid } from "@/lib/store";
import { tipDone } from "@/lib/tips";
import { MonthBars } from "./MonthBars";
import { PaceChart } from "./PaceChart";
import { goalName, monthName, readBudget, readGoals, type BudgetRead } from "./read";
import { goalPast, goalText, goalUsual } from "./words";
import "./budget-page.css";

/** A goal's colour is its category's; the whole month takes the app's own. */
const GoalSwatch = ({ g, b }: { g: GoalScore; b: BudgetRead }) => (g.lineId ? <Swatch hue={b.hueOf(g.lineId)} /> : <span className="budget-swatch is-month" aria-hidden />);

function Status({ g, b }: { g: GoalScore; b: BudgetRead }) {
  const said = goalText(g, b);
  return (
    <HStack gap={1.5} vAlign="start" className={`budget-note${said.warn ? " is-warn" : g.state === "none" ? "" : " is-good"}`}>
      <Icon icon={glyph(said.icon)} size="sm" />
      <Text type="supporting" weight="semibold" hasTabularNumbers color="primary" textWrap="pretty">{said.text}</Text>
    </HStack>
  );
}

/** Up to six months against the goal's line, small enough to stand beside its name: orange is what went over, the pale end is where this month is heading. */
function GoalBars({ g, month }: { g: GoalScore; month: string }) {
  const ahead = g.endMinor ?? 0;
  const top = Math.max(g.capMinor, ahead, ...g.months.map((x) => x.minor)) * 1.06;
  return (
    <span className="goal-bars" style={{ "--goal": g.capMinor / top } as CSSProperties} aria-hidden>
      {g.months.map((x, i) => (
        <span key={x.month} className="goal-bar" data-shown={x.month === month || undefined} style={{ "--h": x.minor / top, "--end": (i === g.months.length - 1 ? Math.max(ahead, x.minor) : x.minor) / top } as CSSProperties} />
      ))}
    </span>
  );
}

/** Spend goals (WCW-227): how each one is going, six months against it, and behind a tap its own graph. `running`: the month still going on. */
export function Goals({ b, running, onNew, onChange }: { b: BudgetRead; running: BudgetRead; onNew: () => void; onChange: (goal: SpendGoal) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  useShowJustAdded();
  const { m, fmt } = b;
  const scores = readGoals(b);
  if (!m || !running.m) return null;
  if (!scores.length) return <FirstGoal b={running} onNew={onNew} />; // about the months to come, whichever one is open
  const now = running.m.month;
  const said = scores.filter((g) => g.state !== "none");
  const kept = said.filter((g) => g.state === "on-track" || g.state === "met").length;
  return (
    <Card padding={4} data-testid="budget-goals">
      <VStack gap={2}>
        {said.length > 1 && <Text weight="semibold" hasTabularNumbers>{m.isPast ? tr("{n} of {all} kept", { n: kept, all: said.length }) : tr("{n} of {all} on track", { n: kept, all: said.length })}</Text>}
        <VStack gap={0} role="list" aria-label={tr("Spend goals")}>
          {scores.map((g) => (
            <HStack key={g.goal.id} role="listitem" className="budget-line" data-added-key={g.goal.id}>
              <button type="button" {...pressable} className="budget-line-open goal-row" aria-label={`${goalName(g, b)}: ${fmt(g.spentMinor)} / ${fmt(g.capMinor)}, ${goalText(g, b).text}`} onClick={() => { haptic("tap"); tipDone("budget-goal"); setOpen(g.goal.id); }}>
                <VStack gap={0.5}>
                  <HStack gap={2} vAlign="center" className="budget-line-name"><GoalSwatch g={g} b={b} /><Text weight="semibold">{goalName(g, b)}</Text></HStack>
                  <Text weight="semibold" hasTabularNumbers><RollingNumber value={fmt(g.spentMinor)} /><Text type="supporting" color="secondary" hasTabularNumbers>{` / ${fmt(g.capMinor)}`}</Text></Text>
                  <Status g={g} b={b} />
                </VStack>
                <GoalBars g={g} month={m.month} />
              </button>
            </HStack>
          ))}
        </VStack>
      </VStack>
      <BottomSheet isOpen={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }} label={goalNameOf(scores, open, b)} padding={4} height="capped">
        {open && <GoalSheet b={b} id={open} now={now} onChange={(goal) => { setOpen(null); onChange(goal); }} onClose={() => setOpen(null)} />}
      </BottomSheet>
    </Card>
  );
}

const goalNameOf = (scores: readonly GoalScore[], id: string | null, b: BudgetRead) => {
  const g = scores.find((x) => x.goal.id === id);
  return g ? goalName(g, b) : "";
};

/** No goal yet: what one is for, and one tap for the categories where it would help most. */
function FirstGoal({ b, onNew }: { b: BudgetRead; onNew: () => void }) {
  const undo = useUndoToast();
  const { m, saved, costs, currency, sp, fmt, whole } = b;
  const goals = saved?.goals ?? [];
  const starts = goalStarts({ costs, currency, m: m!, goals });
  const set = (line: string, capMinor: number) => {
    actions.setGoals(sp.id, withGoal(goals, { id: uid(), line, capMinor }, m!.lines));
    haptic("success");
    undo(tr("Goal set"), () => actions.setGoals(sp.id, goals));
  };
  return (
    <Card padding={4} data-testid="budget-goals">
      <VStack gap={3}>
        <Text color="secondary" textWrap="pretty">{tr("Pick an amount to stay under each month. You see how it is going, and how earlier months did.")}</Text>
        {starts.length > 0 && (
          <VStack gap={0}>
            {starts.map(({ line, capMinor, usualMinor }) => {
              const of = lineByKey(line, m!.lines)!;
              return (
                <HStack key={line} className="budget-line">
                  <button type="button" {...pressable} className="budget-line-open goal-start" onClick={() => set(line, capMinor)}>
                    <Swatch hue={b.hueOf(of.id)} />
                    <VStack className="goal-start-words">
                      <Text weight="semibold" hasTabularNumbers>{tr("{name} under {amount}", { name: of.name, amount: fmt(capMinor) })}</Text>
                      <Text type="supporting" color="secondary" hasTabularNumbers>{tr("usually {amount}", { amount: whole(usualMinor) })}</Text>
                    </VStack>
                    <Icon icon={glyph("plus")} color="accent" />
                  </button>
                </HStack>
              );
            })}
          </VStack>
        )}
        <HStack><Button variant="secondary" label={starts.length ? tr("Choose your own") : tr("Add a spend goal")} onClick={onNew} /></HStack>
      </VStack>
    </Card>
  );
}

/** One goal: the month you tap as a running total against it and against a usual month, then every month side by side. */
function GoalSheet({ b, id, now, onChange, onClose }: { b: BudgetRead; id: string; now: string; onChange: (goal: SpendGoal) => void; onClose: () => void }) {
  const [month, setMonth] = useState(b.m!.month);
  const add = useAdd();
  const undo = useUndoToast();
  const { s, sp, costs, currency, fmt, whole } = b;
  const at = month === b.m!.month ? b : readBudget(s, sp, month);
  const g = readGoals(at).find((x) => x.goal.id === id);
  if (!g || !at.m) return null; // taken off on another phone meanwhile
  const { m } = at;
  const name = goalName(g, b);
  const only = g.lineId ? { lines: m.lines, id: g.lineId } : undefined;
  const usual = usualDaily(costs, currency, month, only);
  const said = tr("{month}: spent {spent} of {plan}", { month: monthName(month), spent: fmt(g.spentMinor), plan: fmt(g.capMinor) });
  const past = goalPast(g, now);
  const addCost = () => { haptic("tap"); onClose(); add("expense", { spaceId: sp.id, inSpace: true, category: g.goal.line, stay: true }); };
  const remove = () => {
    const was = b.saved!.goals ?? [];
    onClose();
    actions.setGoals(sp.id, was.filter((x) => x.id !== id));
    undo(tr("Goal removed"), () => actions.setGoals(sp.id, was));
  };
  return (
    <VStack gap={4}>
      <VStack gap={0.5}>
        <HStack gap={2} vAlign="center"><GoalSwatch g={g} b={b} /><Heading level={2}>{name}</Heading></HStack>
        <Text color="secondary" hasTabularNumbers textWrap="pretty" aria-live="polite">{capital(said)}</Text>
        <Status g={g} b={at} />
      </VStack>
      <Part note={m.isPast ? "" : goalUsual(g, b)}>
        <PaceChart
          key={month}
          daily={spendDays(costsIn(costs, currency, month, only), currency, month).map((d) => d.minor)}
          before={usual ?? undefined}
          beforeLabel={tr("a usual month")}
          day={m.day}
          isPast={m.isPast}
          end={g.endMinor}
          isOver={g.state === "fast" || g.state === "over"}
          endLabel={(amount) => tr("about {amount} by the end of the month", { amount })}
          ceiling={g.capMinor}
          fmt={whole}
          ceilingLabel={tr("{amount} goal", { amount: fmt(g.capMinor) })}
          label={capital(said)}
        />
      </Part>
      {g.months.length > 1 && (
        <Part note={past}>
          <MonthBars bars={g.months} shown={month} running={now} planMinor={g.capMinor} isLimit fmt={whole} onShow={(x) => { haptic("tap"); setMonth(x); }} label={tr("Month by month")} />
        </Part>
      )}
      <VStack gap={2}>
        {!m.isPast && <Button variant="primary" size="lg" width="100%" label={g.lineId ? tr("Add a cost to {name}", { name }) : tr("Add a cost")} icon={<Icon icon={glyph("plus")} />} onClick={addCost} />}
        <HStack gap={2} wrap="wrap">
          <Button variant="secondary" label={tr("Change goal")} icon={<Icon icon={glyph("pencil")} />} onClick={() => { haptic("tap"); onChange(g.goal); }} />
          <Button variant="ghost" label={tr("Remove goal")} onClick={remove} />
        </HStack>
      </VStack>
    </VStack>
  );
}

/** A chart with the sentence it comes down to. */
function Part({ note, children }: { note: string; children: ReactNode }) {
  return (
    <VStack gap={2}>
      {note && <Text weight="semibold" hasTabularNumbers textWrap="pretty">{note}</Text>}
      {children}
    </VStack>
  );
}
