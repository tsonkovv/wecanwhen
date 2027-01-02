"use client";
import { useState, type CSSProperties } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { onDemand } from "@/components/ui/onDemand";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { BUDGET_KINDS } from "@/lib/domain/budgetMonth";
import { capital, list, tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { spaceLabel } from "@/lib/spaceName";
import type { Space, State } from "@/lib/store";
import { useSpacePro } from "@/lib/todayPro";
import { BudgetSheet } from "./BudgetSheet";
import { BudgetLocked, BudgetStart } from "./BudgetStart";
import { monthName, readBudget, type BudgetRead } from "./read";
import { headline } from "./words";
import "./budget-page.css";

// Once per budget, and it brings a date field: not something Today should wait for, or go down with when it can't be had.
const AddSeveral = onDemand(() => import("./AddSeveral").then((m) => m.AddSeveral), null);

/**
 * The budget in three lines, for Today and the space's Costs (WCW-223): the figure, the month
 * filling up in its lines' colours, and what is left. The rest lives on the Budget page, which it
 * opens, so nothing is told twice.
 */
export function BudgetGlance({ s, sp, place }: { s: State; sp: Space; place: "today" | "space" }) {
  const pro = useSpacePro(sp.id);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<boolean | null>(null); // after a first budget: what the month has cost already
  const b = readBudget(s, sp);
  const offered = place === "today" || BUDGET_KINDS.has(sp.kind);
  if (!pro) return offered ? <BudgetLocked spaceId={sp.id} place={place} /> : null;
  const open = () => { haptic("tap"); setEditing(true); };
  return (
    <>
      <BudgetSheet sp={sp} currency={b.currency} saved={b.saved} isOpen={editing} onClose={() => setEditing(false)} onFirst={b.m?.spentMinor ? undefined : () => setAsking(true)} />
      {asking !== null && <AddSeveral b={b} isOpen={asking} isFirst onClose={() => setAsking(false)} />}
      {b.saved ? <Glance b={b} place={place} />
        : offered ? <BudgetStart b={b} onSet={open} />
        : <HStack><Button variant="ghost" label={tr("Set a monthly budget")} icon={<Icon icon={glyph("coins")} />} onClick={open} /></HStack>}
    </>
  );
}

function Glance({ b, place }: { b: BudgetRead; place: "today" | "space" }) {
  const head = headline(b), { sp, m, fmt } = b;
  if (!m || !head) return null;
  const full = Math.max(m.budgetMinor, m.spentMinor, 1);
  const parts = m.rows.length ? m.rows.filter((r) => r.spentMinor > 0) : [{ id: "all", spentMinor: m.spentMinor }];
  const left = m.isOver ? tr("{spent} spent of a {budget} budget.", { spent: fmt(m.spentMinor), budget: fmt(m.budgetMinor) }) : tr("{left} of {budget} left", { left: fmt(m.leftMinor), budget: fmt(m.budgetMinor) });
  return (
    <ClickableCard label={list([tr("Budget"), head.big, left])} href={`/app/budget?space=${encodeURIComponent(sp.id)}`} padding={4} className="budget-glance" data-testid="budget-glance" onClick={() => haptic("tap")}>
      <VStack gap={2}>
        <HStack gap={3} vAlign="center" justify="between">
          <VStack gap={0} className="grow">
            <Text type="supporting" color="secondary">{place === "today" ? `${spaceLabel(sp)}, ${monthName(m.month)}` : capital(monthName(m.month))}</Text>
            <Text weight="bold" hasTabularNumbers className={`budget-glance-big${m.isOver ? " money-neg" : ""}`}><RollingNumber value={head.big} /></Text>
          </VStack>
          <Icon icon={glyph("arrowRight")} color="secondary" />
        </HStack>
        <span className="budget-whole is-slim" aria-hidden>
          {parts.map((r) => <span key={r.id} data-hue={r.id === "all" ? undefined : b.hueOf(r.id)} style={{ "--part": r.spentMinor / full } as CSSProperties} />)}
        </span>
        <Text type="supporting" color="secondary" hasTabularNumbers>{left}</Text>
      </VStack>
    </ClickableCard>
  );
}
