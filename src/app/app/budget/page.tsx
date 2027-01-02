"use client";
/**
 * Budget, a tab of its own (WCW-223, Plamen 2026-12-24: "put monthly budget own page with even
 * more insights and details"). One month at a time, chosen at the top or on any bar, and every
 * part of the page follows it: what can still be spent, how months compare, where it goes, on
 * which days, who paid, and the costs themselves. The budget and its insights are Pro per space
 * (WCW-D76); the costs, their total and where you stand are free (WCW-D130) and stay so here.
 */
import { Fragment, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { SplitBillButton } from "@/components/app/add/SplitBillButton";
import { useAdd } from "@/components/app/add/AddSheet";
import { BudgetHero } from "@/components/app/budget/BudgetHero";
import { BudgetLines } from "@/components/app/budget/BudgetLines";
import { BudgetSheet } from "@/components/app/budget/BudgetSheet";
import { BudgetLocked, BudgetStart } from "@/components/app/budget/BudgetStart";
import { GoalForm } from "@/components/app/budget/GoalForm";
import { Goals } from "@/components/app/budget/Goals";
import { MonthBars } from "@/components/app/budget/MonthBars";
import { MonthCosts } from "@/components/app/budget/MonthCosts";
import { monthName, readBudget, type BudgetRead } from "@/components/app/budget/read";
import { SpendingDays } from "@/components/app/budget/SpendingDays";
import { WhoPaid } from "@/components/app/budget/WhoPaid";
import { CostsSummary } from "@/components/app/costs/CostsSummary";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { budgetCards, type BudgetCard } from "@/lib/budgetLayout";
import { showCard } from "@/lib/cardLayout";
import { todayISO } from "@/lib/dates";
import { monthOf, nextMonth, prevMonth, type SpendGoal } from "@/lib/domain/budget";
import { lineMonths, monthsUnder, monthTotals, type MonthTotal } from "@/lib/domain/budgetInsights";
import { BUDGET_KINDS, budgetSpaces, startSpace, type BudgetMonth } from "@/lib/domain/budgetMonth";
import { capital, list, tr, trn } from "@/lib/i18n";
import { markAfterSheet } from "@/lib/justAdded";
import { haptic, setPrefs, usePrefs } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import { useAppState, type Space, type State } from "@/lib/store";
import { tipDone } from "@/lib/tips";
import { useSpacePro } from "@/lib/todayPro";

// Only for those who arrange the page or add several costs (that sheet brings a date field), so they load then.
const ArrangeBudget = dynamic(() => import("@/components/app/budget/ArrangeBudget").then((m) => m.ArrangeBudget), { ssr: false });
const AddSeveral = dynamic(() => import("@/components/app/budget/AddSeveral").then((m) => m.AddSeveral), { ssr: false });

export default function BudgetPage() {
  return (
    <Suspense fallback={<Skeleton height={320} />}>
      <Budget />
    </Suspense>
  );
}

function Budget() {
  const s = useAppState();
  const asked = useSearchParams().get("space");
  const [chosen, setChosen] = useState<string | null>(null);
  if (!s) return null;
  const spaces = budgetSpaces(s);
  const sp = startSpace(s, chosen ?? asked);
  if (!sp) return <PageHeader title={tr("Budget")} />;
  const choose = (id: string) => {
    if (id === sp.id) return;
    haptic("tap");
    setChosen(id);
    window.history.replaceState(null, "", `/app/budget?space=${encodeURIComponent(id)}`); // Back from a cost or the space comes back here
  };
  return <SpaceBudget key={sp.id} s={s} sp={sp} choice={spaces.length > 1 && (
    <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Show space")}>
      {spaces.map((x) => (
        <ToggleButton key={x.id} label={spaceLabel(x)} size="md" isPressed={x.id === sp.id} onPressedChange={() => choose(x.id)} icon={<span className={`swatch-dot hue-${hueFor(x.kind)}`} aria-hidden />}>{spaceLabel(x)}</ToggleButton>
      ))}
    </HStack>
  )} />;
}

function SpaceBudget({ s, sp, choice }: { s: State; sp: Space; choice: React.ReactNode }) {
  const pro = useSpacePro(sp.id);
  const now = monthOf(todayISO());
  const [month, setMonth] = useState(now);
  const [editing, setEditing] = useState(false);
  const [several, setSeveral] = useState<{ isOpen: boolean; isFirst: boolean } | null>(null);
  const [goal, setGoal] = useState<{ isOpen: boolean; goal?: SpendGoal }>({ isOpen: false });
  const [arranging, setArranging] = useState(false);
  const { budgetLayout } = usePrefs();
  const add = useAdd();
  const running = readBudget(s, sp); // what is usual is about now, whichever month you look at
  const b = pro && month !== now ? readBudget(s, sp, month) : running;
  const edit = () => { haptic("tap"); setEditing(true); };
  const addCost = () => add("expense", { spaceId: sp.id, inSpace: true, stay: true });
  const setGoalFor = (its?: SpendGoal) => { haptic("tap"); setGoal({ isOpen: true, goal: its }); };
  const showGoal = (id: string) => {
    if (budgetLayout?.hidden.includes("goals")) setPrefs({ budgetLayout: showCard(budgetLayout, "goals") }); // asked for: its card comes back
    markAfterSheet(id);
  };
  const addSeveral = (isFirst = false) => { haptic("tap"); setSeveral({ isOpen: true, isFirst }); };
  const arrange = (on: boolean) => { haptic("tap"); setArranging(on); window.scrollTo({ top: 0 }); };
  // Friends and trips mostly split what they do together, so a budget is offered there quietly, not as the first card.
  const shares = BUDGET_KINDS.has(sp.kind);
  const change = b.saved ? (
    <DropdownMenu
      button={{ label: tr("Edit"), "aria-label": tr("Edit budget"), variant: "secondary", icon: <Icon icon={glyph("pencil")} /> }}
      items={[
        { label: tr("Change the budget"), icon: <Icon icon={glyph("coins")} />, onClick: edit },
        { label: tr("Add a spend goal"), icon: <Icon icon={glyph("flag")} />, onClick: () => setGoalFor() },
        { label: tr("Arrange this page"), icon: <Icon icon={glyph("sliders")} />, onClick: () => arrange(true) },
      ]}
      presentation="adaptive" alignment="end" hasChevron={false}
    />
  ) : shares ? undefined : <Button label={tr("Set a budget")} variant="secondary" onClick={edit} />;
  const head = <PageHeader title={tr("Budget")} end={pro ? change : undefined} />;
  if (!pro) return <VStack gap={5}>{head}{choice}<Free s={s} b={b} onAdd={addCost} /></VStack>;
  if (arranging) return <ArrangeBudget onDone={() => arrange(false)} />;
  return (
    <VStack gap={5}>
      <BudgetSheet sp={sp} currency={b.currency} saved={b.saved} isOpen={editing} onClose={() => setEditing(false)} onFirst={running.m?.spentMinor ? undefined : () => addSeveral(true)} />
      {several && <AddSeveral b={running} {...several} onClose={() => setSeveral({ ...several, isOpen: false })} />}
      <GoalForm b={running} {...goal} onClose={() => setGoal((x) => ({ ...x, isOpen: false }))} onSaved={showGoal} />
      {head}
      {choice}
      {!b.saved && shares && <BudgetStart b={running} onSet={edit} isQuiet />}
      {b.m && running.m ? (
        <Insights b={b} running={running} cards={budgetCards(budgetLayout)} onMonth={setMonth} onAdd={addCost} onAddSeveral={() => addSeveral()} onGoal={setGoalFor} onArrange={() => arrange(true)} />
      ) : (
        <Banner status="info" title={tr("One of these costs has a split that doesn’t add up.")} description={tr("Open it under Costs in the space and save it again.")} />
      )}
    </VStack>
  );
}

/** The month, and the cards that explain it in the order you put them. */
function Insights({ b, running, cards, onMonth, onAdd, onAddSeveral, onGoal, onArrange }: {
  b: BudgetRead;
  /** The month still going on. */
  running: BudgetRead;
  cards: BudgetCard[];
  onMonth: (month: string) => void;
  onAdd: () => void;
  onAddSeveral: () => void;
  /** A goal to change; none = a new one. */
  onGoal: (goal?: SpendGoal) => void;
  onArrange: () => void;
}) {
  const m = b.m!, now = running.m!.month;
  // Another month makes the cards above taller or shorter. The bars you tapped stay where they were: not every browser sees to that itself.
  const bars = useRef<HTMLDivElement>(null);
  const barsAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (barsAt.current !== null && bars.current) window.scrollBy(0, bars.current.getBoundingClientRect().top - barsAt.current);
    barsAt.current = null;
  }, [m.month]);
  if (!b.costs.length && !b.saved) return <NoCosts sp={b.sp} onAdd={onAdd} />;

  const totals = monthTotals(b.costs, b.currency, now);
  const first = b.costs.reduce((at, e) => (monthOf(e.date) < at ? monthOf(e.date) : at), now);
  const show = (month: string) => { haptic("tap"); onMonth(month); };
  const showBar = (month: string) => {
    tipDone("budget-month");
    if (month === m.month) return;
    barsAt.current = bars.current?.getBoundingClientRect().top ?? null;
    show(month);
  };
  // Past months say which one they are at every part: the switch may be a screen away.
  const named = (title: string) => (m.isPast ? `${title} · ${monthName(m.month)}` : title);
  const inSpace = `/app/space?id=${encodeURIComponent(b.sp.id)}&tab=money`;
  const hasGoals = !!b.saved?.goals?.length;
  // A card with nothing to say yet stays away.
  const parts: Record<BudgetCard, ReactNode> = {
    lines: m.rows.length > 0 && (
      <VStack gap={3} className="budget-part-lines">
        <SectionHeader title={named(tr("Where it goes"))} action={m.isPast ? undefined : <Button variant="ghost" size="sm" label={tr("Add several")} onClick={onAddSeveral} />} />
        <BudgetLines b={b} now={now} />
      </VStack>
    ),
    goals: b.saved && (
      <VStack gap={3} className="budget-part-goals" data-tour="spend-goals">
        <SectionHeader title={hasGoals ? named(tr("Spend goals")) : tr("Spend goals")} action={hasGoals && !m.isPast ? <Button variant="ghost" size="sm" label={tr("Add a goal")} onClick={() => onGoal()} /> : undefined} />
        <Goals b={b} running={running} onNew={() => onGoal()} onChange={onGoal} />
      </VStack>
    ),
    months: totals.length > 1 && (
      <VStack gap={3} className="budget-part-months" ref={bars}>
        <SectionHeader title={tr("Month by month")} />
        <Months b={b} totals={totals} running={running.m!} onShow={showBar} />
      </VStack>
    ),
    days: m.spentMinor > 0 && (
      <VStack gap={3} className="budget-part-days">
        <SectionHeader title={named(tr("When you spend"))} />
        <SpendingDays b={b} />
      </VStack>
    ),
    people: m.spentMinor > 0 && b.sp.members.length > 1 && (
      <VStack gap={3} className="budget-part-people">
        <SectionHeader title={named(tr("Who paid what"))} action={<Button variant="ghost" size="sm" label={tr("Balances")} href={inSpace} />} />
        <WhoPaid b={b} />
      </VStack>
    ),
    costs: (
      <VStack gap={3} className="budget-part-costs">
        <SectionHeader title={named(tr("Costs"))} action={<Button variant="ghost" size="sm" label={tr("All costs")} href={inSpace} />} />
        {m.spentMinor > 0 ? <MonthCosts key={m.month} b={b} /> : <Text color="secondary">{m.isPast ? tr("Nothing spent that month.") : tr("Nothing spent yet this month.")}</Text>}
      </VStack>
    ),
  };
  return (
    <>
      <div className="budget-parts">
        <BudgetHero b={b} canSort={cards.includes("lines")} earlier={first < m.month ? () => show(prevMonth(m.month)) : undefined} later={m.isPast ? () => show(nextMonth(m.month)) : undefined} onAdd={m.isPast ? undefined : onAdd} />
        {cards.map((c) => <Fragment key={c}>{parts[c]}</Fragment>)}
      </div>
      <HStack justify="center"><Button variant="ghost" label={tr("Arrange this page")} icon={<Icon icon={glyph("sliders")} />} onClick={onArrange} /></HStack>
    </>
  );
}

/** How months compare: what a usual one comes to, and how much of it is the part that changes. */
function Months({ b, totals, running, onShow }: { b: BudgetRead; totals: MonthTotal[]; running: BudgetMonth; onShow: (month: string) => void }) {
  const m = b.m!, now = running.month;
  const fixed = m.lines.filter((c) => m.fixedIds.has(c.id));
  const months = totals.map((t) => t.month);
  const perLine = fixed.map((c) => lineMonths(b.costs, b.currency, m.lines, c.id, months));
  const bars = totals.map((t, i) => ({ ...t, fixedMinor: perLine.reduce((n, xs) => n + xs[i], 0) }));
  const { usualMinor: usual, usualFlexMinor: flex } = running;
  const under = m.budgetMinor ? monthsUnder(totals, m.budgetMinor, now) : 0;
  return (
    <Card padding={4} data-testid="budget-months">
      <VStack gap={3}>
        {usual !== null && (
          <VStack gap={0.5}>
            <Text weight="semibold" hasTabularNumbers>{tr("A usual month comes to {amount}", { amount: b.whole(usual) })}</Text>
            {flex !== null && flex >= 100 && <Text type="supporting" color="secondary" hasTabularNumbers>{tr("About {amount} of it is day-to-day.", { amount: b.whole(flex) })}</Text>}
            {under > 0 && <Text type="supporting" color="secondary">{under === 1 ? tr("Last month stayed inside the budget.") : trn(under, "The last {n} month stayed inside the budget.", "The last {n} months stayed inside the budget.")}</Text>}
          </VStack>
        )}
        <MonthBars bars={bars} shown={m.month} running={now} planMinor={m.budgetMinor} fmt={b.whole} onShow={onShow} label={tr("Month by month")} />
        {(fixed.length > 0 || m.budgetMinor > 0) && (
          <HStack gap={3} wrap="wrap" aria-hidden>
            {fixed.length > 0 && <HStack gap={1.5} vAlign="center"><span className="month-key" /><Text type="supporting" color="secondary">{tr("day-to-day")}</Text></HStack>}
            {fixed.length > 0 && <HStack gap={1.5} vAlign="center"><span className="month-key is-fixed" /><Text type="supporting" color="secondary">{list(fixed.map((c) => c.name.toLocaleLowerCase()))}</Text></HStack>}
            {m.budgetMinor > 0 && <HStack gap={1.5} vAlign="center"><span className="budget-key-line" /><Text type="supporting" color="secondary" hasTabularNumbers>{tr("{amount} budget", { amount: b.fmt(m.budgetMinor) })}</Text></HStack>}
          </HStack>
        )}
      </VStack>
    </Card>
  );
}

function NoCosts({ sp, onAdd }: { sp: Space; onAdd: () => void }) {
  const alone = sp.members.length < 2;
  return (
    <VStack gap={4}>
      <Card variant="muted"><EmptyState isCompact headingLevel={2} title={tr("No costs yet")} description={alone ? tr("Add what you spend: the list and the total build up here.") : tr("Add what you pay for: everyone here sees the list, the total and where each of you stands.")} /></Card>
      <AddCost sp={sp} onAdd={onAdd} />
    </VStack>
  );
}

/** The way in to a cost: alone in a space there are two (WCW-244). */
function AddCost({ sp, onAdd }: { sp: Space; onAdd: () => void }) {
  return (
    <VStack gap={2}>
      <Button variant="primary" size="lg" width="100%" label={tr("Add a cost")} icon={<Icon icon={glyph("plus")} />} onClick={onAdd} />
      <SplitBillButton sp={sp} stay />
    </VStack>
  );
}

/** Without Pro: the costs, their total and where you stand, then what a budget adds. */
function Free({ s, b, onAdd }: { s: State; b: BudgetRead; onAdd: () => void }) {
  const { sp } = b;
  const costs = s.expenses.filter((e) => e.spaceId === sp.id);
  const inSpace = `/app/space?id=${encodeURIComponent(sp.id)}&tab=money`;
  const alone = sp.members.length < 2;
  const locked = sp.kind === "personal"
    ? <Text color="secondary" textWrap="pretty" data-tour="spend-goals">{tr("A monthly budget belongs to a space you share.")}</Text>
    : <BudgetLocked spaceId={sp.id} place="page" />;
  if (!costs.length) return <><NoCosts sp={sp} onAdd={onAdd} />{locked}</>;
  return (
    <>
      <CostsSummary expenses={costs} settlements={s.settlements.filter((x) => x.spaceId === sp.id)} alone={alone} settleHref={inSpace} />
      <AddCost sp={sp} onAdd={onAdd} />
      {locked}
      {!!b.m?.spentMinor && (
        <VStack gap={3}>
          <SectionHeader title={capital(monthName(b.m.month))} action={<Button variant="ghost" size="sm" label={tr("All costs")} href={inSpace} />} />
          <MonthCosts b={b} />
        </VStack>
      )}
    </>
  );
}
