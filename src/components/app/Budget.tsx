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
import { categoryOf, categoryScores, daysInMonth, monthOf, monthScore, OTHER_ID, type BudgetCategory, type CategoryScore, type MonthScore } from "@/lib/domain/budget";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { haptic } from "@/lib/prefs";
import { actions, memberAvatar, memberName, ME, type Space, type State } from "@/lib/store";
import { useSpacePro } from "@/lib/todayPro";
import { BudgetFields, draftFrom, readDraft, type BudgetDraft } from "@/components/app/BudgetFields";
import { hues, Swatch, type Hue } from "@/components/app/BudgetChart";
import { FormSheet } from "@/components/ui/FormSheet";
import { formatLocale } from "@/lib/i18n";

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
  const daysLeft = days - day + 1; // today counts: it can still be spent
  const over = sc.leftMinor < 0;
  const spent = sc.spentMinor;
  const hue = hues(categories);
  const hueOf = (id: string): Hue | "other" => (id === OTHER_ID ? "other" : hue.get(id) ?? "red");
  const catRows = categories.length ? cats(s, sp, currency, categories) : [];
  // Rent and bills land in one go, so the daily figure is for everything else:
  // what is left of the day-to-day lines, over the days left (today included).
  const fixed = new Set(categories.filter((c) => c.preset === "rent" || c.preset === "bills").map((c) => c.id));
  const fixedPlanned = categories.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.plannedMinor, 0);
  const fixedSpent = catRows.filter((c) => fixed.has(c.id)).reduce((n, c) => n + c.spentMinor, 0);
  const flexLeft = budgetMinor - fixedPlanned - (spent - fixedSpent);
  const hasFlex = budgetMinor - fixedPlanned > 0;
  const perDay = hasFlex ? Math.max(0, Math.floor(flexLeft / daysLeft)) : 0;
  const whole = (n: number) => fmt(Math.round(n / 100) * 100);
  const aside = fixed.size ? `, ${categories.filter((c) => fixed.has(c.id)).map((c) => c.name.toLowerCase()).join(" and ")} aside` : "";
  // Each day's spend, for the strip. Fixed costs are left out so one rent day doesn't flatten the month.
  const daily = Array.from({ length: days }, () => 0);
  for (const e of s.expenses) {
    if (e.spaceId !== sp.id || e.currency !== currency || monthOf(e.date) !== sc.month) continue;
    const cat = categories.length ? categoryOf(e.title, categories) : null;
    if (cat && fixed.has(cat)) continue;
    daily[Number(e.date.slice(8, 10)) - 1] += e.totalMinor;
  }
  const planDay = hasFlex ? (budgetMinor - fixedPlanned) / days : 0;
  const peakI = daily.slice(0, day).reduce((m, v, i, xs) => (v > xs[m] ? i : m), 0);
  const peak = daily[peakI] > 0 ? { i: peakI, v: daily[peakI] } : null;
  // Where a column's centre and a bar's top sit inside the strip (6px padding, 40px of bar height, 4px floor).
  const col = (i: number) => `calc(6px + (100% - 12px) * ${((i + 0.5) / days).toFixed(4)})`;
  const lift = (h: number) => `${(6 + 4 + Math.min(1, h) * 40).toFixed(1)}px`;
  const scale = Math.max(planDay * 2.5, perDay * 2, 1); // the daily figure sits about halfway up, so a big day stands out
  const members = sp.members.length ? sp.members : [{ id: ME, name: s.profile.name }];
  const shared = members.length > 1;
  const nameOf = (id: string) => (id === ME ? "You" : memberName(s, id));
  const fullName = (id: string) => (id === ME ? s.profile.name : memberName(s, id));
  const people = sc.people.filter((p) => members.some((m) => m.id === p.memberId));
  const month = monthName(sc.month);

  // The headline: one figure that tells you what you can still do.
  const headline = over
    ? { big: `${fmt(-sc.leftMinor)} over`, small: `${month}’s budget is ${fmt(budgetMinor)}`, tone: "over" as const }
    : hasFlex && daysLeft > 1
      ? { big: `${whole(perDay)} a day`, small: spent === 0 ? `for the ${daysLeft} days left of a ${fmt(budgetMinor)} month${aside}.` : `for the ${daysLeft} days left${aside}. ${fmt(sc.leftMinor)} of the ${fmt(budgetMinor)} month left overall.`, tone: "ok" as const }
      : { big: `${fmt(sc.leftMinor)} left`, small: daysLeft === 1 ? `last day of ${month}` : `of ${fmt(budgetMinor)} for ${month}`, tone: "ok" as const };

  return (
    <Card padding={4} elevation="low" className="budget-board">
      {sheet}
      <VStack gap={4}>
        <HStack justify="between" vAlign="center" gap={2}>
          <Text type="label" color="secondary">{place === "today" ? `${sp.name}, ${month}` : month}</Text>
          <HStack gap={1}>
            <Button label="Add cost" variant="ghost" icon={<Icon icon={glyph("plus")} />} onClick={() => add("expense", { spaceId: sp.id })} />
            <Button label="Edit" aria-label="Edit budget" variant="ghost" icon={<Icon icon={glyph("pencil")} />} onClick={open} />
          </HStack>
        </HStack>

        <VStack gap={1}>
          <Heading level={3} type="display-3">
            <span key={headline.big} className={`budget-tick${headline.tone === "over" ? " money-neg" : ""}`}>{headline.big}</span>
          </Heading>
          <Text color="secondary" hasTabularNumbers textWrap="pretty" aria-live="polite">{headline.small}</Text>
        </VStack>

        {/* The month on a calendar strip: a column per day. Past days show what was spent; the days ahead show the daily figure as an outline. */}
        <VStack gap={1}>
          <span
            className="budget-days"
            role="img"
            aria-label={`${month}: spent ${fmt(spent)} so far${hasFlex && !over ? `, about ${whole(perDay)} a day left for day-to-day` : ""}`}
          >
            {daily.map((v, i) => {
              const d = i + 1;
              const when = d < day ? "is-past" : d === day ? "is-today" : "is-ahead";
              const h = d > day ? perDay / scale : v / scale;
              return (
                <span
                  key={d}
                  className={`budget-day ${when}${v === 0 && d <= day ? " is-zero" : ""}${h > 1 ? " is-capped" : ""}`}
                  style={{ ["--h" as string]: Math.min(1, h).toFixed(3) }}
                />
              );
            })}
            {/* What the bars mean, said on the strip: the biggest day so far, and the daily figure over the days ahead. */}
            {peak && (
              <span className="budget-days-note" style={{ insetInlineStart: col(peak.i), insetBlockEnd: lift(peak.v / scale) }} aria-hidden>
                <Text type="supporting" weight="semibold" hasTabularNumbers>{whole(peak.v)}</Text>
              </span>
            )}
            {hasFlex && !over && day < days && (
              <>
                <span className="budget-days-line" style={{ insetInlineStart: `calc(${col(day)} - 1px)`, insetBlockEnd: lift(perDay / scale) }} aria-hidden />
                <span className="budget-days-note is-ahead" style={{ insetInlineEnd: "8px", insetBlockEnd: `calc(${lift(perDay / scale)} + 2px)` }} aria-hidden>
                  <Text type="supporting" weight="semibold" hasTabularNumbers>{whole(perDay)} a day</Text>
                </span>
              </>
            )}
          </span>
          <span className="budget-axis" aria-hidden>
            {day > 3 && <Text type="supporting" color="secondary">1</Text>}
            <span className="budget-axis-today" style={{ insetInlineStart: `${(100 * (day - 0.5)) / days}%` }}><Text type="supporting" weight="semibold">Today</Text></span>
            {day < days - 3 && <Text type="supporting" color="secondary">{days}</Text>}
          </span>
        </VStack>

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
                  <Text weight="semibold" hasTabularNumbers><span key={a.paidMinor} className="budget-tick">{fmt(a.paidMinor)}</span></Text>
                </HStack>
                <HStack gap={2} vAlign="center">
                  <Text weight="semibold" hasTabularNumbers><span key={b.paidMinor} className="budget-tick">{fmt(b.paidMinor)}</span></Text>
                  <Avatar name={fullName(b.memberId)} src={avatarSrc(memberAvatar(s, b.memberId))} size="sm" tooltip={false} />
                </HStack>
              </HStack>
              <span className="budget-tug" role="img" aria-label={`Paid this month: ${nameOf(a.memberId)} ${fmt(a.paidMinor)}, ${nameOf(b.memberId)} ${fmt(b.paidMinor)}`}>
                <span className="budget-tug-a" style={{ inlineSize: `${(100 * a.paidMinor) / paidTotal}%` }} />
                <span className="budget-tug-b" />
              </span>
              <Text color="secondary" hasTabularNumbers textWrap="pretty">
                {behind
                  ? `${behind.memberId === ME ? "You are" : `${nameOf(behind.memberId)} is`} ${fmt(-behind.aheadMinor)} behind on this month’s costs`
                  : "Even on this month’s costs"}
                {(() => { const u = people.find((p) => p.vsUsualMinor); return u ? `. ${nameOf(u.memberId)} paid ${fmt(Math.abs(u.vsUsualMinor!))} ${u.vsUsualMinor! > 0 ? "more" : "less"} than usual.` : "."; })()}
              </Text>
            </VStack>
          );
        })()}
        {shared && spent > 0 && people.length > 2 && (
          <HStack gap={2} wrap="wrap" role="list" aria-label="Who paid what">
            {people.map((p) => (
              <span key={p.memberId} className="budget-pill" role="listitem">
                <Text weight="semibold">{nameOf(p.memberId)}</Text>
                <Text hasTabularNumbers className={p.aheadMinor < 0 ? "money-neg" : undefined}>{p.aheadMinor === 0 ? "even" : p.aheadMinor > 0 ? `+${fmt(p.aheadMinor)}` : `−${fmt(-p.aheadMinor)}`}</Text>
              </span>
            ))}
          </HStack>
        )}

        {categories.length > 0 && (
          <span className="budget-cats" role="list" aria-label="Where it goes this month">
            {(catRows.length ? catRows : categories.map((c) => ({ ...c, spentMinor: 0, usualMinor: null }))).map((c) => {
              const out = c.plannedMinor > 0 && c.spentMinor > c.plannedMinor;
              const pct = c.plannedMinor ? Math.min(100, (100 * c.spentMinor) / c.plannedMinor) : c.spentMinor ? 100 : 0;
              return (
                <span key={c.id} className="budget-cat" role="listitem" data-hue={hueOf(c.id)}>
                  <HStack gap={1.5} vAlign="center"><Swatch hue={hueOf(c.id)} /><Text type="supporting" weight="semibold">{c.name}</Text></HStack>
                  <Text type="supporting" hasTabularNumbers className={out ? "money-neg" : undefined}>
                    <span key={c.spentMinor} className="budget-tick">{fmt(c.spentMinor)}</span>
                    {c.plannedMinor > 0 && <Text type="supporting" color="secondary" hasTabularNumbers>{` / ${fmt(c.plannedMinor)}`}</Text>}
                  </Text>
                  <span className={`budget-meter${out ? " is-over" : ""}`} aria-hidden><span style={{ inlineSize: `${pct}%` }} /></span>
                </span>
              );
            })}
          </span>
        )}

        <HStack gap={2} wrap="wrap">
          {categories.length === 0 && <Button variant="secondary" label="Split into rent, bills, groceries" onClick={open} />}
          {place === "today" && <Button variant="ghost" label="All costs" href={`/app/space?id=${sp.id}&tab=money`} />}
        </HStack>
      </VStack>
    </Card>
  );
}
