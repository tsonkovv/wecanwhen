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
import { avatarSrc } from "@/lib/avatars";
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
import { budgetNotes, categoryOf, categoryScores, daysInMonth, monthOf, monthScore, OTHER_ID, prevMonth, type BudgetCategory, type BudgetNote, type CategoryScore, type MonthScore } from "@/lib/domain/budget";
import type { IconName } from "@/components/Icon";
import { tipDone } from "@/lib/tips";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { haptic } from "@/lib/prefs";
import { actions, memberAvatar, memberName, ME, type Expense, type Space, type State } from "@/lib/store";
import { useSpacePro } from "@/lib/todayPro";
import { BudgetFields, draftFrom, readDraft, type BudgetDraft } from "@/components/app/BudgetFields";
import { hues, Swatch, type Hue } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { formatLocale, list, tr, trc, trn } from "@/lib/i18n";
import { spaceLabel } from "@/lib/spaceName";

/** Kinds of space a monthly budget is offered for unprompted. Others can still set one from Expenses. */
const BUDGET_KINDS = new Set(["couple", "household", "family"]);

/** The space Today's budget card is about: the one being looked at, else the first couple, then household. */
export function budgetSpace(s: State): Space | undefined {
  const active = s.activeSpaceId ? s.spaces.find((x) => x.id === s.activeSpaceId) : undefined;
  if (active) return BUDGET_KINDS.has(active.kind) || s.budgets.some((b) => b.spaceId === active.id && b.monthlyMinor > 0) ? active : undefined;
  const withBudget = s.spaces.find((x) => x.kind !== "personal" && s.budgets.some((b) => b.spaceId === x.id && b.monthlyMinor > 0));
  return withBudget ?? s.spaces.find((x) => x.kind === "couple") ?? s.spaces.find((x) => BUDGET_KINDS.has(x.kind));
}

const loc = () => formatLocale();

/** Currency for a new budget: the one most of this space's costs use, else the profile's. */
function likelyCurrency(s: State, spaceId: string): Currency {
  const n = new Map<Currency, number>();
  for (const e of s.expenses) if (e.spaceId === spaceId) n.set(e.currency, (n.get(e.currency) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.profile.currency;
}

function cats(s: State, sp: Space, currency: Currency, categories: readonly BudgetCategory[], month = monthOf(todayISO())): CategoryScore[] {
  try {
    return categoryScores({ expenses: s.expenses.filter((e) => e.spaceId === sp.id), currency, month, categories });
  } catch {
    return [];
  }
}

function score(s: State, sp: Space, currency: Currency, budgetMinor: number, month = monthOf(todayISO())): MonthScore | null {
  const today = todayISO();
  try {
    return monthScore({
      expenses: s.expenses.filter((e) => e.spaceId === sp.id),
      currency,
      month,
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
    <FormSheet isOpen={isOpen} onOpenChange={(o) => !o && onClose()} label={tr("Monthly budget")} height="capped" padding={4}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }}>
        <VStack gap={5}>
          <VStack gap={0.5}>
            <Heading level={2}>{tr("Monthly budget")}</Heading>
            <Text color="secondary" textWrap="pretty">{people > 1 ? tr("{space}, shared by {n}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp), n: people }) : tr("{space}. Put in what each thing costs in a month; the total adds itself up.", { space: spaceLabel(sp) })}</Text>
          </VStack>
          <BudgetFields value={draft} onChange={setDraft} currency={currency} people={people} kind={sp.kind} />
          <Button type="submit" variant="primary" size="lg" width="100%" label={read.ok && read.monthlyMinor === 0 && saved?.monthlyMinor ? tr("Remove budget") : tr("Save budget")} isDisabled={!read.ok || (read.monthlyMinor === 0 && !saved?.monthlyMinor)} />
        </VStack>
      </form>
    </FormSheet>
  );
}

/** The line under "€40 a day": the days left, the fixed costs set aside, and what is left overall once anything is spent. */
function daysText(n: number, budget: string, left: string | null, aside: string): string {
  if (left === null) {
    return aside
      ? trn(n, "for the {n} day left of a {budget} month, {fixed} aside.", "for the {n} days left of a {budget} month, {fixed} aside.", { budget, fixed: aside })
      : trn(n, "for the {n} day left of a {budget} month.", "for the {n} days left of a {budget} month.", { budget });
  }
  return aside
    ? trn(n, "for the {n} day left, {fixed} aside. {left} of the {budget} month left overall.", "for the {n} days left, {fixed} aside. {left} of the {budget} month left overall.", { budget, left, fixed: aside })
    : trn(n, "for the {n} day left. {left} of the {budget} month left overall.", "for the {n} days left. {left} of the {budget} month left overall.", { budget, left });
}

/** "Mia paid €5 more than usual." (null name = you) */
function usualText(name: string | null, amount: string, more: boolean): string {
  if (name === null) return more ? tr("You paid {amount} more than usual.", { amount }) : tr("You paid {amount} less than usual.", { amount });
  return more ? tr("{name} paid {amount} more than usual.", { name, amount }) : tr("{name} paid {amount} less than usual.", { name, amount });
}

/** One note under the headline as a sentence, with its icon and whether it is a warning. */
function noteText(n: BudgetNote, ctx: { name: (id: string) => string; fmt: (n: number) => string; whole: (n: number) => string }): { icon: IconName; text: string; warn: boolean } {
  switch (n.kind) {
    case "over-line":
      return { icon: "flag", warn: true, text: tr("{name} is {amount} over its plan.", { name: ctx.name(n.id), amount: ctx.fmt(n.overMinor) }) };
    case "unsorted":
      return { icon: "info", warn: false, text: tr("{amount} matches no line yet. Add costs from a line below and they count there.", { amount: ctx.fmt(n.minor) }) };
    case "due":
      return { icon: "calendar", warn: false, text: tr("Still to pay this month: {lines}.", { lines: list(n.lines.map((l) => `${ctx.name(l.id).toLocaleLowerCase()} ${ctx.fmt(l.minor)}`)) }) };
    case "pace":
      return n.vsPlanMinor > 0
        ? { icon: "clock", warn: true, text: tr("At this pace the month ends {amount} over plan.", { amount: ctx.whole(n.vsPlanMinor) }) }
        : n.vsPlanMinor < 0
          ? { icon: "clock", warn: false, text: tr("At this pace the month ends {amount} under plan.", { amount: ctx.whole(-n.vsPlanMinor) }) }
          : { icon: "clock", warn: false, text: tr("At this pace the month ends about on plan.") };
    case "last-month":
      return n.diffMinor > 0
        ? { icon: "repeat", warn: false, text: tr("{amount} more than by this day last month.", { amount: ctx.whole(n.diffMinor) }) }
        : { icon: "repeat", warn: false, text: tr("{amount} less than by this day last month.", { amount: ctx.whole(-n.diffMinor) }) };
  }
}

/**
 * The month as a running total (WCW-150): a solid line of what was spent up to
 * today, a dashed line on to the month's end at today's pace, and the plan as a
 * dashed ceiling. Every mark carries its own label; the chart shares the
 * headline's basis. Lines are SVG stretched to the box (strokes keep their
 * width); labels are HTML so the text never stretches.
 */
function PaceChart({ daily, day, isPast, ceiling, fmt, ceilingLabel, label }: {
  daily: number[]; day: number; isPast: boolean; ceiling: number; fmt: (n: number) => string; ceilingLabel: string; label: string;
}) {
  const days = daily.length;
  const cum = [0];
  for (const v of daily) cum.push(cum[cum.length - 1] + v);
  const now = cum[day];
  const showPace = !isPast && day >= 3 && day < days - 4 && now > 0;
  const paceEnd = showPace ? Math.round((now * days) / day) : now;
  const yMax = Math.max(ceiling, paceEnd, now, 1) * 1.12;
  const X = (d: number) => (100 * d) / days;
  const Y = (v: number) => 14 + (1 - v / yMax) * 82; // top 14 % kept for labels
  const pts = cum.slice(0, day + 1).map((v, d) => `${X(d).toFixed(2)},${Y(v).toFixed(2)}`);
  const area = `M0,96 L${pts.join(" L")} L${X(day).toFixed(2)},96 Z`;
  const paceOver = paceEnd > ceiling;
  const nowX = Math.min(86, Math.max(14, X(day)));
  const nearCeiling = Y(now) < 40; // too close to the top: the label goes under the dot
  const at = (x: number) => `calc(10px + (100% - 20px) * ${(x / 100).toFixed(4)})`; // the svg sits 10px in from each side
  return (
    <VStack gap={1}>
      <span className={`budget-pace${paceOver ? " is-over" : ""}`} role="img" aria-label={label}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <line className="budget-pace-ceiling" x1="0" x2="100" y1={Y(ceiling)} y2={Y(ceiling)} vectorEffect="non-scaling-stroke" />
          <path className="budget-pace-area" d={area} />
          {showPace && <line className="budget-pace-ahead" x1={X(day)} y1={Y(now)} x2="100" y2={Y(paceEnd)} vectorEffect="non-scaling-stroke" />}
          <polyline className="budget-pace-line" points={pts.join(" ")} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="budget-pace-dot" style={{ insetInlineStart: at(X(day)), insetBlockStart: `${Y(now)}%` }} aria-hidden />
        <span className={`budget-pace-note is-now${nearCeiling ? " is-below" : ""}`} style={{ insetInlineStart: at(nowX), insetBlockStart: `${Y(now)}%` }} aria-hidden>
          <Text type="supporting" weight="semibold" hasTabularNumbers>{isPast ? tr("{amount} spent", { amount: fmt(now) }) : tr("{amount} so far", { amount: fmt(now) })}</Text>
        </span>
      </span>
      <span className="budget-axis" aria-hidden>
        {(isPast || day > 3) && <Text type="supporting" color="secondary">1</Text>}
        {!isPast && <span className="budget-axis-today" style={{ insetInlineStart: `${(100 * (day - 0.5)) / days}%` }}><Text type="supporting" weight="semibold">{tr("Today")}</Text></span>}
        {(isPast || day < days - 3) && <Text type="supporting" color="secondary">{days}</Text>}
      </span>
      {/* The dashed lines are named in a key under the chart, so no label ever sits on another. */}
      <HStack gap={3} wrap="wrap" className="budget-pace-key" aria-hidden>
        <HStack gap={1.5} vAlign="center"><span className="budget-key-line is-ceiling" /><Text type="supporting" color="secondary" hasTabularNumbers>{ceilingLabel}</Text></HStack>
        {showPace && <HStack gap={1.5} vAlign="center"><span className={`budget-key-line is-ahead${paceOver ? " is-over" : ""}`} /><Text type="supporting" weight="semibold" hasTabularNumbers className={paceOver ? "money-neg" : undefined}>{tr("{amount} at this pace", { amount: fmt(paceEnd) })}</Text></HStack>}
      </HStack>
    </VStack>
  );
}

const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(loc(), { month: "long", timeZone: "UTC" });

export function BudgetBoard({ s, sp, place }: { s: State; sp: Space; place: "today" | "space" }) {
  const pro = useSpacePro(sp.id);
  const add = useAdd();
  const saved = s.budgets.find((b) => b.spaceId === sp.id);
  const currency = saved?.currency ?? likelyCurrency(s, sp.id);
  const [editing, setEditing] = useState(false);
  // Months back from this one (0 = now): the header's arrows look at earlier months.
  const [back, setBack] = useState(0);
  const thisMonth = monthOf(todayISO());
  const viewMonth = Array.from({ length: back }).reduce<string>((m) => prevMonth(m), thisMonth);
  const budgetMinor = saved?.monthlyMinor ?? 0;
  const categories = saved?.categories ?? [];
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, loc());
  const sc = score(s, sp, currency, budgetMinor, viewMonth);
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
              <Text weight="semibold">{tr("One budget for the month")}</Text>
              <Text color="secondary" textWrap="pretty">{place === "today" ? tr("Rent, bills, groceries and the rest, each with its amount. See where the month goes and who has paid their part.") : tr("Rent, bills, groceries and the rest, each with its amount. See where the month goes and who has paid their part. Part of Pro.")}</Text>
            </VStack>
            {/* Today has one Pro prompt for all its locked cards (ProPrompt.tsx); here only a quiet lock. */}
            {place === "today" ? <ProLock /> : <HStack><Button variant="secondary" label={tr("See Pro")} href={`/app/pro?space=${encodeURIComponent(sp.id)}`} /></HStack>}
          </VStack>
        </HStack>
      </Card>
    );
  }

  if (!budgetMinor) {
    if (place === "space" && !BUDGET_KINDS.has(sp.kind)) {
      return <>{sheet}<HStack><Button variant="ghost" label={tr("Set a monthly budget")} icon={<Icon icon={glyph("coins")} />} onClick={open} /></HStack></>;
    }
    return (
      <Card padding={4}>
        {sheet}
        <VStack gap={3}>
          <HStack gap={3} vAlign="center">
            <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("What do you share each month?")}</Text>
              <Text color="secondary" textWrap="pretty">{tr("{space}: rent, bills, groceries. Put in what each costs and watch the month fill up.", { space: spaceLabel(sp) })}</Text>
            </VStack>
          </HStack>
          <HStack gap={2} wrap="wrap">
            {sc?.usualSpentMinor ? (
              <Button variant="secondary" label={tr("Use your usual {amount}", { amount: fmt(sc.usualSpentMinor) })} onClick={() => { actions.setBudget(sp.id, currency, sc.usualSpentMinor!); haptic("success"); }} />
            ) : null}
            <Button variant="primary" label={tr("Set a budget")} onClick={open} />
          </HStack>
        </VStack>
      </Card>
    );
  }
  if (!sc) return null;

  const days = daysInMonth(sc.month);
  const isPast = sc.month < thisMonth;
  const day = isPast ? days : Number(todayISO().slice(8, 10));
  // Earlier months with costs, so the back arrow only shows when there is something to see.
  const firstMonth = s.expenses.reduce((m, e) => (e.spaceId === sp.id && e.currency === currency && monthOf(e.date) < m ? monthOf(e.date) : m), thisMonth);
  const canBack = firstMonth < sc.month && back < 12;
  const step = (n: number) => { haptic("tap"); setBack((b) => Math.max(0, b + n)); };
  const daysLeft = isPast ? 0 : days - day + 1; // today counts: it can still be spent
  const over = sc.leftMinor < 0;
  const spent = sc.spentMinor;
  const hue = hues(categories);
  const hueOf = (id: string): Hue | "other" => (id === OTHER_ID ? "other" : hue.get(id) ?? "red");
  const catRows = categories.length ? cats(s, sp, currency, categories, sc.month) : [];
  // Rent and bills land in one go, so the daily figure is for everything else:
  // what is left of the day-to-day lines, over the days left (today included).
  const fixed = new Set(categories.filter((c) => c.preset === "rent" || c.preset === "bills").map((c) => c.id));
  const fixedPlanned = categories.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.plannedMinor, 0);
  const fixedSpent = catRows.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.spentMinor, 0);
  const flexLeft = budgetMinor - fixedPlanned - (spent - fixedSpent);
  const hasFlex = budgetMinor - fixedPlanned > 0;
  const perDay = hasFlex && daysLeft > 0 ? Math.max(0, Math.floor(flexLeft / daysLeft)) : 0;
  const whole = (n: number) => fmt(Math.round(n / 100) * 100);
  const aside = fixed.size ? list(categories.filter((c) => fixed.has(c.id)).map((c) => c.name.toLocaleLowerCase())) : "";
  // Each day's spend, for the strip. Fixed costs are left out so one rent day doesn't flatten the month.
  const daily = Array.from({ length: days }, () => 0);
  for (const e of s.expenses) {
    if (e.spaceId !== sp.id || e.currency !== currency || monthOf(e.date) !== sc.month) continue;
    const cat = categories.length ? categoryOf(e.title, categories) : null;
    if (cat && fixed.has(cat)) continue;
    daily[Number(e.date.slice(8, 10)) - 1] += e.totalMinor;
  }
  // The chart shares the headline's basis: day-to-day spend against the day-to-day plan
  // while there is one and the month isn't over budget; otherwise every cost against the budget.
  const flexBasis = hasFlex && !over && !isPast;
  const dailyAll = Array.from({ length: days }, () => 0);
  for (const e of s.expenses) if (e.spaceId === sp.id && e.currency === currency && monthOf(e.date) === sc.month) dailyAll[Number(e.date.slice(8, 10)) - 1] += e.totalMinor;
  const chartDaily = flexBasis ? daily : dailyAll;
  const chartCeiling = flexBasis ? budgetMinor - fixedPlanned : budgetMinor;
  const members = sp.members.length ? sp.members : [{ id: ME, name: s.profile.name }];
  const shared = members.length > 1;
  const nameOf = (id: string) => (id === ME ? trc("person", "You") : memberName(s, id));
  const fullName = (id: string) => (id === ME ? s.profile.name : memberName(s, id));
  const people = sc.people.filter((p) => members.some((m) => m.id === p.memberId));
  const month = monthName(sc.month);
  const catName = (id: string) => (id === OTHER_ID ? tr("Other") : categories.find((c) => c.id === id)?.name ?? "");
  const monthCosts = s.expenses.filter((e) => e.spaceId === sp.id && e.currency === currency && monthOf(e.date) === sc.month);
  // What is worth knowing beyond the headline: a line over plan, rent still to pay, where the pace ends the month, last month.
  const notes = categories.length || monthCosts.length
    ? budgetNotes({ expenses: s.expenses.filter((e) => e.spaceId === sp.id), currency, month: sc.month, day, budgetMinor, cats: catRows, fixedIds: fixed, max: 5 })
        .filter((n) => n.kind !== "pace") // the chart draws the pace, labelled
        .slice(0, 2)
        .map((n) => noteText(n, { name: catName, fmt, whole }))
    : [];
  // The last few costs of the month, newest first (same day: the one added last).
  const recent = monthCosts.map((e, i) => ({ e, i })).sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i).slice(0, 3).map((x) => x.e);
  const addTo = (c: { id: string; name: string }) => {
    haptic("tap");
    tipDone("budget-line");
    add("expense", c.id === OTHER_ID ? { spaceId: sp.id } : { spaceId: sp.id, title: c.name });
  };
  const openCost = (e: Expense) => { haptic("tap"); add("expense", { spaceId: sp.id, expenseId: e.id }); };

  // The headline: one figure that tells you what you can still do.
  const headline = isPast
    ? { big: over ? tr("{amount} over", { amount: fmt(-sc.leftMinor) }) : tr("{amount} under budget", { amount: fmt(sc.leftMinor) }), small: tr("{spent} spent of a {budget} budget.", { spent: fmt(spent), budget: fmt(budgetMinor) }), tone: over ? "over" as const : "ok" as const }
    : over
    ? { big: tr("{amount} over", { amount: fmt(-sc.leftMinor) }), small: tr("{spent} spent of a {budget} budget.", { spent: fmt(spent), budget: fmt(budgetMinor) }), tone: "over" as const }
    : hasFlex && daysLeft > 1
      ? { big: tr("{amount} a day", { amount: whole(perDay) }), small: daysText(daysLeft, fmt(budgetMinor), spent === 0 ? null : fmt(sc.leftMinor), aside), tone: "ok" as const }
      : { big: tr("{amount} left", { amount: fmt(sc.leftMinor) }), small: daysLeft === 1 ? tr("last day of {month}", { month }) : tr("of {budget} for {month}", { budget: fmt(budgetMinor), month }), tone: "ok" as const };

  return (
    <Card padding={4} elevation="low" className="budget-board">
      {sheet}
      <VStack gap={4}>
        <HStack justify="between" vAlign="center" gap={2} className="budget-head">
          <HStack gap={0.5} vAlign="center" className="budget-month">
            {canBack && <Button label={tr("Earlier month")} variant="ghost" size="sm" isIconOnly icon={<Icon icon={glyph("arrowRight")} className="budget-back" />} onClick={() => step(1)} />}
            <Text type="label" color="secondary" className="budget-month-name">{place === "today" && !isPast ? `${spaceLabel(sp)}, ${month}` : isPast && sc.month.slice(0, 4) !== thisMonth.slice(0, 4) ? `${month} ${sc.month.slice(0, 4)}` : month}</Text>
            {back > 0 && <Button label={tr("Later month")} variant="ghost" size="sm" isIconOnly icon={<Icon icon={glyph("arrowRight")} />} onClick={() => step(-1)} />}
          </HStack>
          {!isPast && <HStack gap={1} className="budget-edit">
            <Button label={tr("Edit")} aria-label={tr("Edit budget")} variant="ghost" icon={<Icon icon={glyph("pencil")} />} onClick={open} />
          </HStack>}
        </HStack>

        <VStack gap={1}>
          <Heading level={3} type="display-3">
            <RollingNumber value={headline.big} className={headline.tone === "over" ? "money-neg" : undefined} />
          </Heading>
          <Text color="secondary" hasTabularNumbers textWrap="pretty" aria-live="polite">{headline.small}</Text>
        </VStack>

        {/* The month as a running total against the plan, with where today's pace ends it (WCW-150). */}
        <PaceChart
          daily={chartDaily}
          day={day}
          isPast={isPast}
          ceiling={chartCeiling}
          fmt={whole}
          ceilingLabel={flexBasis ? tr("{amount} for day-to-day", { amount: whole(chartCeiling) }) : tr("{amount} budget", { amount: whole(chartCeiling) })}
          label={flexBasis ? tr("{month}: {spent} of {plan} for day-to-day spent so far, about {amount} a day left", { month, spent: fmt(chartDaily.slice(0, day).reduce((a, b) => a + b, 0)), plan: fmt(chartCeiling), amount: whole(perDay) }) : tr("{month}: spent {spent} of {plan}", { month, spent: fmt(spent), plan: fmt(chartCeiling) })}
        />

        {notes.length > 0 && (
          <VStack gap={1.5} className="budget-notes" role="list" aria-label={tr("Worth knowing")}>
            {notes.map((n) => (
              <HStack key={n.text} gap={2} vAlign="start" role="listitem" className={n.warn ? "budget-note is-warn" : "budget-note"}>
                <Icon icon={glyph(n.icon)} size="sm" />
                <Text type="supporting" hasTabularNumbers textWrap="pretty">{n.text}</Text>
              </HStack>
            ))}
          </VStack>
        )}

        {/* Who paid what: the hero once two people share costs. One basis only: each person's fair share of what has been spent. */}
        {shared && spent > 0 && people.length === 2 && (() => {
          const [a, b] = people[0].memberId === ME ? people : [people[1], people[0]];
          const paidTotal = a.paidMinor + b.paidMinor || 1;
          const behind = a.aheadMinor < 0 ? a : b.aheadMinor < 0 ? b : null;
          return (
            <VStack gap={2}>
              <HStack justify="between" vAlign="center" gap={2}>
                <HStack gap={2} vAlign="center">
                  <Avatar name={fullName(a.memberId)} src={avatarSrc(memberAvatar(s, a.memberId))} size="sm" tooltip={false} />
                  <Text weight="semibold" hasTabularNumbers><RollingNumber value={fmt(a.paidMinor)} /></Text>
                </HStack>
                <HStack gap={2} vAlign="center">
                  <Text weight="semibold" hasTabularNumbers><RollingNumber value={fmt(b.paidMinor)} /></Text>
                  <Avatar name={fullName(b.memberId)} src={avatarSrc(memberAvatar(s, b.memberId))} size="sm" tooltip={false} />
                </HStack>
              </HStack>
              <span className="budget-tug" role="img" aria-label={tr("Paid this month: {a} {aPaid}, {b} {bPaid}", { a: nameOf(a.memberId), aPaid: fmt(a.paidMinor), b: nameOf(b.memberId), bPaid: fmt(b.paidMinor) })}>
                <span className="budget-tug-a" style={{ inlineSize: `${(100 * a.paidMinor) / paidTotal}%` }} />
                <span className="budget-tug-b" />
              </span>
              <Text color="secondary" hasTabularNumbers textWrap="pretty">
                {isPast
                  ? behind
                    ? behind.memberId === ME ? tr("You were {amount} behind that month.", { amount: fmt(-behind.aheadMinor) }) : tr("{name} was {amount} behind that month.", { name: nameOf(behind.memberId), amount: fmt(-behind.aheadMinor) })
                    : tr("Even that month.")
                  : behind
                  ? behind.memberId === ME ? tr("You are {amount} behind on this month’s costs.", { amount: fmt(-behind.aheadMinor) }) : tr("{name} is {amount} behind on this month’s costs.", { name: nameOf(behind.memberId), amount: fmt(-behind.aheadMinor) })
                  : tr("Even on this month’s costs.")}
                {(() => { const u = people.find((p) => p.vsUsualMinor); return u ? ` ${usualText(u.memberId === ME ? null : nameOf(u.memberId), fmt(Math.abs(u.vsUsualMinor!)), u.vsUsualMinor! > 0)}` : ""; })()}
              </Text>
            </VStack>
          );
        })()}
        {shared && spent > 0 && people.length > 2 && (
          <HStack gap={2} wrap="wrap" role="list" aria-label={tr("Who paid what")}>
            {people.map((p) => (
              <span key={p.memberId} className="budget-pill" role="listitem">
                <Text weight="semibold">{nameOf(p.memberId)}</Text>
                <Text hasTabularNumbers className={p.aheadMinor < 0 ? "money-neg" : undefined}><RollingNumber value={p.aheadMinor === 0 ? tr("even") : p.aheadMinor > 0 ? `+${fmt(p.aheadMinor)}` : `−${fmt(-p.aheadMinor)}`} /></Text>
              </span>
            ))}
          </HStack>
        )}

        {categories.length > 0 && (
          <span className="budget-cats" role="list" aria-label={tr("Where it goes this month")}>
            {(catRows.length ? catRows : categories.map((c) => ({ ...c, spentMinor: 0, usualMinor: null }))).map((c) => {
              const out = c.plannedMinor > 0 && c.spentMinor > c.plannedMinor;
              const pct = c.plannedMinor ? Math.min(100, (100 * c.spentMinor) / c.plannedMinor) : c.spentMinor ? 100 : 0;
              return (
                <span key={c.id} role="listitem" className="budget-cat-item">
                <button type="button" className="budget-cat" data-hue={hueOf(c.id)} data-tip="budget-line" disabled={isPast} onClick={() => addTo({ id: c.id, name: catName(c.id) })} aria-label={tr("Add a cost to {name}, {spent} so far", { name: catName(c.id), spent: fmt(c.spentMinor) })}>
                  <HStack gap={1.5} vAlign="center"><Swatch hue={hueOf(c.id)} /><Text type="supporting" weight="semibold">{catName(c.id)}</Text>{!isPast && <span className="budget-cat-plus" aria-hidden><Icon icon={glyph("plus")} size="sm" /></span>}</HStack>
                  <Text type="supporting" hasTabularNumbers className={out ? "money-neg" : undefined}>
                    <RollingNumber value={fmt(c.spentMinor)} />
                    {c.plannedMinor > 0 && <Text type="supporting" color="secondary" hasTabularNumbers>{` / ${fmt(c.plannedMinor)}`}</Text>}
                  </Text>
                  <span className={`budget-meter${out ? " is-over" : ""}`} aria-hidden><span style={{ inlineSize: `${pct}%` }} /></span>
                </button>
                </span>
              );
            })}
          </span>
        )}

        {recent.length > 0 && (
          <VStack gap={0} className="budget-recent" role="list" aria-label={tr("Latest costs")}>
            {recent.map((e) => {
              const cat = categories.length ? categoryOf(e.title, categories) : null;
              const when = e.date === todayISO() ? tr("Today") : new Date(`${e.date}T12:00:00Z`).toLocaleDateString(loc(), { day: "numeric", month: "short", timeZone: "UTC" });
              return (
                <span key={e.id} role="listitem">
                  <button type="button" className="budget-recent-row" onClick={() => openCost(e)} aria-label={tr("Change {title}, {amount}", { title: e.title, amount: fmt(e.totalMinor) })}>
                    {categories.length > 0 && <Swatch hue={cat ? hueOf(cat) : "other"} />}
                    <VStack gap={0} className="budget-recent-what">
                      <Text weight="semibold" className="budget-recent-title">{e.title}</Text>
                      <Text type="supporting" color="secondary">{shared ? `${nameOf(e.paidBy)} · ${when}` : when}</Text>
                    </VStack>
                    <Text weight="semibold" hasTabularNumbers>{fmt(e.totalMinor)}</Text>
                  </button>
                </span>
              );
            })}
          </VStack>
        )}

        <HStack gap={2} wrap="wrap">
          {!isPast && <Button label={tr("Add cost")} variant="secondary" icon={<Icon icon={glyph("plus")} />} onClick={() => add("expense", { spaceId: sp.id })} />}
          {categories.length === 0 && <Button variant="secondary" label={tr("Split into rent, bills, groceries")} onClick={open} />}
          {place === "today" && <Button variant="ghost" label={monthCosts.length > recent.length ? trn(monthCosts.length, "See all {n} cost", "See all {n} costs") : tr("All costs")} endContent={<Icon icon={glyph("arrowRight")} />} href={`/app/space?id=${sp.id}&tab=money`} />}
        </HStack>
      </VStack>
    </Card>
  );
}
