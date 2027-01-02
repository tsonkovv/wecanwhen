"use client";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SplitBillButton } from "@/components/app/add/SplitBillButton";
import { glyph } from "@/components/ui/glyph";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { budgetNotes, prevMonth } from "@/lib/domain/budget";
import { dailyMinor, readMonth } from "@/lib/domain/budgetMonth";
import { capital, tr } from "@/lib/i18n";
import { PaceChart } from "./PaceChart";
import { monthName, type BudgetRead } from "./read";
import { headline, noteText } from "./words";
import "./budget-page.css";

/** The month at a glance (WCW-089, WCW-150): one figure, the running total against the plan, and what is worth knowing. */
export function BudgetHero({ b, canSort, earlier, later, onAdd }: { b: BudgetRead; /** The card where costs without a category are sorted is on the page. */ canSort: boolean; earlier?: () => void; later?: () => void; onAdd?: () => void }) {
  const { m, costs, currency, fmt, whole } = b;
  const head = headline(b);
  if (!m || !head) return null;
  const month = monthName(m.month);
  const flexes = m.basis === "day-to-day";
  const daily = dailyMinor(costs, currency, m);
  const plan = flexes ? m.flexPlanMinor : m.budgetMinor;
  // The month before on this one's basis, so the two lines can be laid over each other.
  const last = readMonth({ expenses: costs, currency, month: prevMonth(m.month), today: `${m.month}-01`, budgetMinor: m.budgetMinor, lines: m.lines, memberIds: [] });
  const notes = budgetNotes({ expenses: costs, currency, month: m.month, day: m.day, budgetMinor: m.budgetMinor, cats: m.rows, fixedIds: m.fixedIds, max: 5 })
    .filter((n) => canSort || n.kind !== "unsorted")
    .map((n) => noteText(n, b))
    .filter((n) => n !== null)
    .slice(0, 2);
  const turns = earlier || later;
  return (
    <Card padding={4} elevation="low" className="budget-hero" data-testid="budget-hero">
      <VStack gap={4}>
        <VStack gap={1}>
          <HStack gap={0.5} vAlign="center" className={turns ? "budget-turn" : undefined}>
            {turns && <Button label={tr("Earlier month")} variant="ghost" size="sm" isIconOnly isDisabled={!earlier} icon={<Icon icon={glyph("arrowRight")} className="budget-back" />} onClick={earlier} />}
            <Text type="label" color="secondary" aria-live="polite">{capital(month)}</Text>
            {turns && <Button label={tr("Later month")} variant="ghost" size="sm" isIconOnly isDisabled={!later} icon={<Icon icon={glyph("arrowRight")} />} onClick={later} />}
          </HStack>
          <Heading level={2} type="display-3"><RollingNumber value={head.big} className={m.isOver ? "money-neg" : undefined} /></Heading>
          <Text color="secondary" hasTabularNumbers textWrap="pretty" aria-live="polite">{head.small}</Text>
        </VStack>
        {plan > 0 && (
          <PaceChart
            key={m.month}
            daily={daily}
            before={last ? dailyMinor(costs, currency, { ...last, basis: m.basis }) : undefined}
            day={m.day}
            isPast={m.isPast}
            ceiling={plan}
            fmt={whole}
            ceilingLabel={flexes ? tr("{amount} for day-to-day", { amount: whole(plan) }) : tr("{amount} budget", { amount: whole(plan) })}
            label={flexes ? tr("{month}: {spent} of {plan} for day-to-day spent so far, about {amount} a day left", { month, spent: fmt(m.flexSpentMinor), plan: fmt(plan), amount: whole(m.perDayMinor ?? Math.max(0, plan - m.flexSpentMinor)) }) : tr("{month}: spent {spent} of {plan}", { month, spent: fmt(m.spentMinor), plan: fmt(plan) })}
          />
        )}
        {notes.length > 0 && (
          <VStack gap={1.5} role="list" aria-label={tr("Worth knowing")}>
            {notes.map((n) => (
              <HStack key={n.text} gap={2} vAlign="start" role="listitem" className={n.warn ? "budget-note is-warn" : "budget-note"}>
                <Icon icon={glyph(n.icon)} size="sm" />
                <Text type="supporting" hasTabularNumbers textWrap="pretty">{n.text}</Text>
              </HStack>
            ))}
          </VStack>
        )}
        {onAdd && (
          <VStack gap={2}>
            <Button label={tr("Add a cost")} variant="primary" size="lg" width="100%" icon={<Icon icon={glyph("plus")} />} onClick={onAdd} />
            <SplitBillButton sp={b.sp} stay />
          </VStack>
        )}
      </VStack>
    </Card>
  );
}
