"use client";
/**
 * Shared monthly budget (WCW-077, WCW-082, redo WCW-087). The card answers three
 * questions at a glance: how much of the month is gone (a ring split by
 * category, the plan faint until something is spent), are we on pace (a named
 * badge, not an unlabelled tick), and who has paid their part (each person
 * against their share of the budget, from day one). Editing happens in a sheet
 * with an amount per line; the ring there redraws as you type. The card itself
 * redraws whenever a cost is added, edited or synced from the other phone.
 * Pro per space (WCW-D76). Records money; never moves it.
 */
import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useAdd } from "@/components/app/add/AddSheet";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { ProLock } from "@/components/today/ProPrompt";
import { todayISO } from "@/lib/dates";
import { categoryScores, daysInMonth, monthOf, monthScore, OTHER_ID, type BudgetCategory, type CategoryScore, type MonthScore } from "@/lib/domain/budget";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { haptic } from "@/lib/prefs";
import { actions, memberName, ME, type Space, type State } from "@/lib/store";
import { useSpacePro } from "@/lib/todayPro";
import { BudgetFields, draftFrom, readDraft, type BudgetDraft } from "@/components/app/BudgetFields";
import { BudgetRing, hues, Swatch, type Hue, type RingPart } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";

/** Kinds of space a monthly budget is offered for unprompted. Others can still set one from Expenses. */
const BUDGET_KINDS = new Set(["couple", "household", "family"]);

/** The space Today's budget card is about: the one being looked at, else the first couple, then household. */
export function budgetSpace(s: State): Space | undefined {
  const active = s.activeSpaceId ? s.spaces.find((x) => x.id === s.activeSpaceId) : undefined;
  if (active) return BUDGET_KINDS.has(active.kind) || s.budgets.some((b) => b.spaceId === active.id && b.monthlyMinor > 0) ? active : undefined;
  const withBudget = s.spaces.find((x) => x.kind !== "personal" && s.budgets.some((b) => b.spaceId === x.id && b.monthlyMinor > 0));
  return withBudget ?? s.spaces.find((x) => x.kind === "couple") ?? s.spaces.find((x) => BUDGET_KINDS.has(x.kind));
}

const loc = () => (typeof navigator !== "undefined" ? navigator.language : "en");

/** Currency for a new budget: the one most of this space's costs use, else the profile's. */
function likelyCurrency(s: State, spaceId: string): Currency {
  const n = new Map<Currency, number>();
  for (const e of s.expenses) if (e.spaceId === spaceId) n.set(e.currency, (n.get(e.currency) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.profile.currency;
}

function cats(s: State, sp: Space, currency: Currency, categories: readonly BudgetCategory[]): CategoryScore[] {
  try {
    return categoryScores({ expenses: s.expenses.filter((e) => e.spaceId === sp.id), currency, month: monthOf(todayISO()), categories });
  } catch {
    return [];
  }
}

function score(s: State, sp: Space, currency: Currency, budgetMinor: number): MonthScore | null {
  const today = todayISO();
  try {
    return monthScore({
      expenses: s.expenses.filter((e) => e.spaceId === sp.id),
      currency,
      month: monthOf(today),
      budgetMinor,
      memberIds: sp.members.map((m) => m.id),
      today,
    });
  } catch {
    return null; // a damaged split shows on the Expenses tab itself
  }
}

/** Editing the budget: a sheet with a line per category and a ring that follows the typing. */
function BudgetSheet({ sp, currency, saved, isOpen, onClose }: { sp: Space; currency: Currency; saved: { monthlyMinor: number; categories?: BudgetCategory[] } | undefined; isOpen: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState<BudgetDraft>(() => draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  // A fresh draft each time it opens (while rendering, not in an effect).
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (isOpen) setDraft(draftFrom(saved?.categories, saved?.monthlyMinor ?? 0, sp.kind));
  }
  const read = readDraft(draft);
  const people = sp.members.length || 1;
  const save = () => {
    if (!read.ok) return; // the line shows what can't be read
    try {
      actions.setBudget(sp.id, currency, read.monthlyMinor, read.categories);
      haptic("success");
    } catch { return; }
    onClose();
  };
  return (
    <FormSheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} label="Monthly budget" height="capped" padding={4}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <VStack gap={5}>
          <VStack gap={0.5}>
            <Heading level={2}>Monthly budget</Heading>
            <Text color="secondary" textWrap="pretty">{sp.name}{people > 1 ? `, shared by ${people}` : ""}. Put in what each thing costs in a month; the total adds itself up.</Text>
          </VStack>
          <BudgetFields value={draft} onChange={setDraft} currency={currency} people={people} kind={sp.kind} />
          <Button type="submit" variant="primary" size="lg" width="100%" label={read.ok && read.monthlyMinor === 0 && saved?.monthlyMinor ? "Remove budget" : "Save budget"} isDisabled={!read.ok || (read.monthlyMinor === 0 && !saved?.monthlyMinor)} />
        </VStack>
      </form>
    </FormSheet>
  );
}

const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(loc(), { month: "long", timeZone: "UTC" });

export function BudgetBoard({ s, sp, place }: { s: State; sp: Space; place: "today" | "space" }) {
  const pro = useSpacePro(sp.id);
  const add = useAdd();
  const saved = s.budgets.find((b) => b.spaceId === sp.id);
  const currency = saved?.currency ?? likelyCurrency(s, sp.id);
  const [editing, setEditing] = useState(false);
  const budgetMinor = saved?.monthlyMinor ?? 0;
  const categories = saved?.categories ?? [];
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, loc());
  const sc = score(s, sp, currency, budgetMinor);
  const sheet = pro ? <BudgetSheet sp={sp} currency={currency} saved={saved} isOpen={editing} onClose={() => setEditing(false)} /> : null;
  const open = () => { haptic("tap"); setEditing(true); };

  if (!pro) {
    if (place === "space" && !BUDGET_KINDS.has(sp.kind)) return null;
    return (
      <Card padding={4}>
        <HStack gap={3} vAlign="start">
          <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
          <VStack gap={2}>
            <VStack gap={0.5}>
              <Text weight="semibold">One budget for the month</Text>
              <Text color="secondary" textWrap="pretty">Rent, bills, groceries and the rest, each with its amount. See where the month goes and who has paid their part.{place === "today" ? "" : " Part of Pro."}</Text>
            </VStack>
            {/* Today has one Pro prompt for all its locked cards (ProPrompt.tsx); here only a quiet lock. */}
            {place === "today" ? <ProLock /> : <HStack><Button variant="secondary" label="See Pro" href={`/app/pro?space=${encodeURIComponent(sp.id)}`} /></HStack>}
          </VStack>
        </HStack>
      </Card>
    );
  }

  if (!budgetMinor) {
    if (place === "space" && !BUDGET_KINDS.has(sp.kind)) {
      return <>{sheet}<HStack><Button variant="ghost" label="Set a monthly budget" icon={<Icon icon={glyph("coins")} />} onClick={open} /></HStack></>;
    }
    return (
      <Card padding={4}>
        {sheet}
        <VStack gap={3}>
          <HStack gap={3} vAlign="center">
            <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">What do you share each month?</Text>
              <Text color="secondary" textWrap="pretty">{sp.name}: rent, bills, groceries. Put in what each costs and watch the month fill up.</Text>
            </VStack>
          </HStack>
          <HStack gap={2} wrap="wrap">
            {sc?.usualSpentMinor ? (
              <Button variant="secondary" label={`Use your usual ${fmt(sc.usualSpentMinor)}`} onClick={() => { actions.setBudget(sp.id, currency, sc.usualSpentMinor!); haptic("success"); }} />
            ) : null}
            <Button variant="primary" label="Set a budget" onClick={open} />
          </HStack>
        </VStack>
      </Card>
    );
  }
  if (!sc) return null;

  const days = daysInMonth(sc.month);
  const day = Number(todayISO().slice(8, 10));
  const left = days - day;
  const over = sc.leftMinor < 0;
  const spent = sc.spentMinor;
  const name = (id: string) => (id === ME ? "You" : memberName(s, id));
  const hue = hues(categories);
  const hueOf = (id: string): Hue | "other" => (id === OTHER_ID ? "other" : hue.get(id) ?? "red");
  const catRows = categories.length ? cats(s, sp, currency, categories) : [];
  // The ring: what was spent, by category; before anything is spent, the plan, faint.
  const planning = spent === 0;
  const ring: RingPart[] = categories.length
    ? planning ? categories.map((c) => ({ id: c.id, minor: c.plannedMinor, hue: hueOf(c.id) })) : catRows.map((c) => ({ id: c.id, minor: c.spentMinor, hue: hueOf(c.id) }))
    : [{ id: "all", minor: planning ? budgetMinor : spent, hue: "violet" }];
  const ringLabel = planning
    ? `Nothing spent yet. Plan: ${categories.length ? categories.map((c) => `${c.name} ${fmt(c.plannedMinor)}`).join(", ") : fmt(budgetMinor)}`
    : `Spent ${fmt(spent)} of ${fmt(budgetMinor)}${catRows.length ? `: ${catRows.map((c) => `${c.name} ${fmt(c.spentMinor)}`).join(", ")}` : ""}`;
  // Pace: where even day-to-day spending would be by today. Rent and bills land in
  // one go, so with lines they are left out of it; within 5% counts as on pace.
  const fixed = new Set(categories.filter((c) => c.preset === "rent" || c.preset === "bills").map((c) => c.id));
  const flexBudget = budgetMinor - categories.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.plannedMinor, 0);
  const flexSpent = spent - catRows.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.spentMinor, 0);
  const paceGap = flexSpent - Math.round((flexBudget * day) / days);
  const onPace = Math.abs(paceGap) <= Math.max(flexBudget, 1) * 0.05;
  const whole = (n: number) => fmt(Math.round(n / 100) * 100); // pace is a feel, not a ledger line
  const pace = planning || flexBudget <= 0 ? null : onPace ? <Badge variant="neutral" label="On pace" /> : paceGap > 0 ? <Badge variant="warning" label={`${whole(paceGap)} over pace`} /> : <Badge variant="success" label={`${whole(-paceGap)} under pace`} />;
  // Each person's part of the budget (split evenly), and what they paid towards it.
  const members = sp.members.length ? sp.members : [{ id: ME, name: s.profile.name }];
  const shareMinor = Math.round(budgetMinor / members.length);
  const paidBy = new Map(sc.people.map((p) => [p.memberId, p]));
  const unusual = sc.lines.filter((l) => l.vsUsualMinor).slice(0, 2);

  return (
    <Card padding={4} elevation="low" className="budget-board">
      {sheet}
      <VStack gap={5}>
        <HStack justify="between" vAlign="center" gap={2}>
          <Text type="label" color="secondary">{place === "today" ? `${sp.name} · ${monthName(sc.month)}` : monthName(sc.month)}</Text>
          <Button variant="ghost" label="Edit" icon={<Icon icon={glyph("pencil")} />} onClick={open} />
        </HStack>

        <HStack gap={4} vAlign="center">
          <BudgetRing parts={ring} scaleMinor={Math.max(budgetMinor, spent)} isPlan={planning} isOver={over} label={ringLabel}>
            <Text type="label" color="secondary">Spent</Text>
            <Text type="large" weight="bold" hasTabularNumbers><span key={spent} className="budget-tick">{fmt(spent)}</span></Text>
            <Text type="supporting" color="secondary" hasTabularNumbers>of {fmt(budgetMinor)}</Text>
          </BudgetRing>
          <VStack gap={1.5}>
            <Text weight="semibold" hasTabularNumbers className={over ? "money-neg" : undefined} aria-live="polite">
              <span key={sc.leftMinor} className="budget-tick">{over ? `${fmt(-sc.leftMinor)} over` : `${fmt(sc.leftMinor)} left`}</span>
            </Text>
            <Text type="supporting" color="secondary">{left === 0 ? "Last day of the month" : `${left} ${left === 1 ? "day" : "days"} to go`}</Text>
            {pace && <HStack>{pace}</HStack>}
            {planning && <Text type="supporting" color="secondary" textWrap="pretty">Nothing spent yet. The faint ring is your plan.</Text>}
          </VStack>
        </HStack>

        {catRows.length > 0 ? (
          <VStack gap={3} role="list" aria-label="Where it goes this month">
            {(planning ? categories.map((c) => ({ id: c.id, name: c.name, plannedMinor: c.plannedMinor, spentMinor: 0, usualMinor: null as number | null })) : catRows).map((c) => {
              const out = c.plannedMinor > 0 && c.spentMinor > c.plannedMinor;
              const pct = c.plannedMinor ? Math.min(100, (100 * c.spentMinor) / c.plannedMinor) : c.spentMinor ? 100 : 0;
              return (
                <VStack key={c.id} gap={1} role="listitem">
                  <HStack justify="between" gap={2} vAlign="center">
                    <HStack gap={2} vAlign="center">
                      <Swatch hue={hueOf(c.id)} />
                      <Text weight="semibold">{c.name}</Text>
                    </HStack>
                    <Text hasTabularNumbers className={`budget-num${out ? " money-neg" : ""}`}>
                      <span key={c.spentMinor} className="budget-tick">{fmt(c.spentMinor)}</span>
                      {c.plannedMinor > 0 && <Text color="secondary" hasTabularNumbers>{` / ${fmt(c.plannedMinor)}`}</Text>}
                    </Text>
                  </HStack>
                  <span className={`budget-meter${out ? " is-over" : ""}`} data-hue={hueOf(c.id)} aria-hidden><span style={{ inlineSize: `${pct}%` }} /></span>
                  {c.usualMinor !== null && Math.abs(c.usualMinor - c.spentMinor) > c.usualMinor * 0.1 && (
                    <Text type="supporting" color="secondary" hasTabularNumbers>{`Usually ${fmt(c.usualMinor)} by month end`}</Text>
                  )}
                </VStack>
              );
            })}
          </VStack>
        ) : (
          <HStack><Button variant="secondary" label="Split it into rent, bills, groceries" icon={<Icon icon={glyph("coins")} />} onClick={open} /></HStack>
        )}

        <VStack gap={3} role="list" aria-label="Each person's part">
          <Text type="label" color="secondary">{members.length > 1 ? "Each person’s part" : "Your part"}</Text>
          {members.map((m) => {
            const p = paidBy.get(m.id);
            const paid = p?.paidMinor ?? 0;
            const pct = shareMinor ? Math.min(100, (100 * paid) / shareMinor) : 0;
            return (
              <HStack key={m.id} gap={3} vAlign="center" role="listitem">
                <Avatar name={m.id === ME ? s.profile.name : memberName(s, m.id)} size="md" tooltip={false} />
                <VStack gap={1} width="100%">
                  <HStack justify="between" gap={2} vAlign="center">
                    <Text weight="semibold">{name(m.id)}</Text>
                    <Text hasTabularNumbers className="budget-num">
                      <span key={paid} className="budget-tick">{fmt(paid)}</span>
                      <Text color="secondary" hasTabularNumbers>{` / ${fmt(shareMinor)}`}</Text>
                    </Text>
                  </HStack>
                  <span className="budget-meter is-person" aria-hidden><span style={{ inlineSize: `${pct}%` }} /></span>
                  {!planning && p && members.length > 1 && (
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      {p.aheadMinor === 0 ? <Badge variant="neutral" label="Even" /> : p.aheadMinor > 0 ? <Badge variant="success" label={`${fmt(p.aheadMinor)} ahead`} /> : <Badge variant="warning" label={`${fmt(-p.aheadMinor)} to even`} />}
                      {p.vsUsualMinor ? <Text type="supporting" color="secondary" hasTabularNumbers>{`${fmt(Math.abs(p.vsUsualMinor))} ${p.vsUsualMinor > 0 ? "more" : "less"} than usual`}</Text> : null}
                    </HStack>
                  )}
                </VStack>
              </HStack>
            );
          })}
        </VStack>

        {unusual.length > 0 && (
          <VStack gap={1}>
            <Text type="label" color="secondary">Not the usual</Text>
            {unusual.map((l) => (
              <HStack key={l.title} justify="between" gap={2}>
                <Text>{l.title}</Text>
                <Text hasTabularNumbers className={`budget-num ${l.vsUsualMinor! > 0 ? "money-neg" : "money-pos"}`}>
                  {fmt(l.totalMinor)} · {l.vsUsualMinor! > 0 ? "+" : "−"}{fmt(Math.abs(l.vsUsualMinor!))}
                </Text>
              </HStack>
            ))}
          </VStack>
        )}

        <HStack gap={2} wrap="wrap">
          <Button variant="secondary" label="Add a cost" icon={<Icon icon={glyph("plus")} />} onClick={() => add("expense", { spaceId: sp.id })} />
          {place === "today" && <Button variant="ghost" label="All costs" href={`/app/space?id=${sp.id}&tab=money`} />}
        </HStack>
      </VStack>
    </Card>
  );
}
