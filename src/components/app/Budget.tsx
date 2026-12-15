"use client";
/**
 * Shared monthly budget (WCW-077, WCW-082): the month's budget as lines (rent,
 * bills, groceries…) or one number, a thin bar split by category, a meter per
 * category, and a scoreboard of who paid what against their fair share and
 * their usual month. Everything redraws as you type the budget and whenever a
 * cost is added, edited or synced from the other phone.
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
import { List, ListItem } from "@astryxdesign/core/List";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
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
import { BudgetFields, draftFrom, hues, readDraft, SplitBar, type BudgetDraft, type Hue } from "@/components/app/BudgetFields";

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

export function BudgetBoard({ s, sp, place }: { s: State; sp: Space; place: "today" | "space" }) {
  const pro = useSpacePro(sp.id);
  const add = useAdd();
  const saved = s.budgets.find((b) => b.spaceId === sp.id);
  const currency = saved?.currency ?? likelyCurrency(s, sp.id);
  const [draft, setDraft] = useState<BudgetDraft | null>(null);
  const read = draft ? readDraft(draft) : null;
  // While editing, the card shows what is typed; a field that can't be read yet shows the saved budget.
  const live = read?.ok ? read : null;
  const budgetMinor = live?.monthlyMinor ?? saved?.monthlyMinor ?? 0;
  const categories = live?.categories ?? saved?.categories ?? [];
  const fmt = (n: number) => formatMoney({ amountMinor: n, currency }, loc());
  const sc = score(s, sp, currency, budgetMinor);
  const people = sp.members.length || 1;

  if (!pro) {
    if (place === "space" && !BUDGET_KINDS.has(sp.kind)) return null;
    return (
      <Card padding={4}>
        <HStack gap={3} vAlign="start">
          <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
          <VStack gap={2}>
            <VStack gap={0.5}>
              <Text weight="semibold">One budget for the month</Text>
              <Text color="secondary" textWrap="pretty">Split it into rent, bills, groceries and the rest, and see, as costs come in, where it went and who paid what.{place === "today" ? "" : " Part of Pro."}</Text>
            </VStack>
            {/* Today has one Pro prompt for all its locked cards (ProPrompt.tsx); here only a quiet lock. */}
            {place === "today" ? <ProLock /> : <HStack><Button variant="secondary" label="See Pro" href={`/app/pro?space=${encodeURIComponent(sp.id)}`} /></HStack>}
          </VStack>
        </HStack>
      </Card>
    );
  }

  const open = () => setDraft(draftFrom(saved?.categories, saved?.monthlyMinor ?? 0));
  const close = () => setDraft(null);
  const commit = () => {
    if (!read?.ok) return; // keep editing; the field shows why
    try {
      actions.setBudget(sp.id, currency, read.monthlyMinor, read.categories);
      haptic("success");
    } catch { return; }
    close();
  };
  const editor = draft && (
    <form
      onSubmit={(e) => { e.preventDefault(); commit(); }}
      onKeyDown={(e) => { if (e.key === "Escape") close(); }}
    >
      <VStack gap={3}>
        <BudgetFields value={draft} onChange={setDraft} currency={currency} people={people} kind={sp.kind} autoFocus={!!saved?.monthlyMinor} />
        <HStack gap={2}>
          <Button variant="primary" type="submit" label="Save budget" isDisabled={!read?.ok} />
          <Button variant="ghost" label="Cancel" onClick={close} />
        </HStack>
      </VStack>
    </form>
  );

  if (!saved?.monthlyMinor && !draft) {
    if (place === "space" && !BUDGET_KINDS.has(sp.kind)) {
      return <HStack><Button variant="ghost" label="Set a monthly budget" icon={<Icon icon={glyph("coins")} />} onClick={open} /></HStack>;
    }
    return (
      <Card padding={4}>
        <VStack gap={3}>
          <HStack gap={3} vAlign="center">
            <Tile hue="green"><Icon icon={glyph("coins")} /></Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">What do you share each month?</Text>
              <Text color="secondary" textWrap="pretty">{sp.name}: rent, bills, groceries. Put in what each costs and watch it fill up.</Text>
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
  const over = sc.leftMinor < 0;
  const ahead = sc.spentMinor > sc.paceMinor && !over;
  const name = (id: string) => (id === ME ? "You" : memberName(s, id));
  const lines = sc.lines.filter((l) => l.vsUsualMinor);
  const nobody = sc.spentMinor === 0;
  const hue = hues(categories);
  const catRows = categories.length ? cats(s, sp, currency, categories) : [];
  const hueOf = (id: string): Hue | "other" => (id === OTHER_ID ? "other" : hue.get(id) ?? "red");
  const planning = !!draft;
  const bar = planning
    ? { parts: categories.map((c) => ({ id: c.id, minor: c.plannedMinor, hue: hueOf(c.id) })), scale: budgetMinor, over: false, label: `Plan: ${categories.map((c) => `${c.name} ${fmt(c.plannedMinor)}`).join(", ")}` }
    : { parts: catRows.map((c) => ({ id: c.id, minor: c.spentMinor, hue: hueOf(c.id) })), scale: Math.max(budgetMinor, sc.spentMinor), over, label: `Spent ${fmt(sc.spentMinor)} of ${fmt(budgetMinor)}: ${catRows.map((c) => `${c.name} ${fmt(c.spentMinor)}`).join(", ")}` };

  return (
    <Card padding={4} elevation="low" className="budget-board">
      <VStack gap={4}>
        <VStack gap={2}>
          <HStack justify="between" vAlign="end" gap={2}>
            <VStack gap={0}>
              <Text type="label" color="secondary">{place === "today" ? `${sp.name} · this month` : "This month"}</Text>
              <HStack gap={2} vAlign="end" wrap="wrap">
                <Heading level={3} type="display-3"><span key={sc.spentMinor} className="budget-tick">{fmt(sc.spentMinor)}</span></Heading>
                <Text color="secondary" hasTabularNumbers>of <span key={budgetMinor} className="budget-tick">{fmt(budgetMinor)}</span></Text>
              </HStack>
            </VStack>
            {!draft && <Button variant="ghost" label="Edit budget" onClick={open} />}
          </HStack>
          {categories.length > 0 ? (
            <SplitBar parts={bar.parts} scaleMinor={bar.scale} over={bar.over} label={bar.label} />
          ) : (
            <ProgressBar
              label="Spent this month"
              isLabelHidden
              value={Math.min(sc.spentMinor, budgetMinor || 1)}
              max={budgetMinor || 1}
              variant={over ? "error" : ahead ? "warning" : "accent"}
              marks={budgetMinor && day < days ? [{ value: sc.paceMinor, label: "Today" }] : undefined}
            />
          )}
          <Text color={over ? "inherit" : "secondary"} className={over ? "money-neg" : undefined} hasTabularNumbers aria-live="polite">
            {over
              ? `${fmt(-sc.leftMinor)} over budget`
              : `${fmt(sc.leftMinor)} left · ${days - day === 0 ? "last day" : `${days - day} ${days - day === 1 ? "day" : "days"} to go`}`}
            {sc.usualSpentMinor !== null ? ` · usually ${fmt(sc.usualSpentMinor)} a month` : ""}
          </Text>
        </VStack>

        {editor}

        {catRows.length > 0 && !draft && (
          <List aria-label="Where it went this month">
            {catRows.map((c) => {
              const out = c.plannedMinor > 0 && c.spentMinor > c.plannedMinor;
              const near = c.plannedMinor > 0 && c.spentMinor < c.plannedMinor && c.spentMinor >= c.plannedMinor * 0.9;
              return (
                <ListItem
                  key={c.id}
                  align="first-line"
                  startContent={<span className="budget-swatch" data-hue={hueOf(c.id)} aria-hidden />}
                  label={
                    <HStack justify="between" gap={2} vAlign="center" width="100%">
                      <Text weight="semibold">{c.name}</Text>
                      <Text hasTabularNumbers className={out ? "money-neg" : undefined}>
                        <span key={c.spentMinor} className="budget-tick">{fmt(c.spentMinor)}</span>
                        {c.plannedMinor > 0 ? <Text color="secondary" hasTabularNumbers>{` of ${fmt(c.plannedMinor)}`}</Text> : null}
                      </Text>
                    </HStack>
                  }
                  description={
                    <VStack gap={1}>
                      {c.plannedMinor > 0 && (
                        <ProgressBar label={`${c.name}: spent of planned`} isLabelHidden value={Math.min(c.spentMinor, c.plannedMinor)} max={c.plannedMinor} variant={out ? "error" : near ? "warning" : "neutral"} />
                      )}
                      {c.usualMinor !== null && c.usualMinor !== c.spentMinor && (
                        <Text type="supporting" color="secondary" hasTabularNumbers>{`Usually ${fmt(c.usualMinor)}`}</Text>
                      )}
                    </VStack>
                  }
                />
              );
            })}
          </List>
        )}

        {draft ? null : nobody ? (
          <Text color="secondary" textWrap="pretty">No shared costs this month yet. Add rent or the first shop and the scoreboard starts.</Text>
        ) : (
          <List hasDividers aria-label="Who paid what this month">
            {sc.people.filter((p) => p.paidMinor || p.partMinor).map((p) => (
              <ListItem
                key={p.memberId}
                align="first-line"
                startContent={<Avatar name={p.memberId === ME ? s.profile.name : memberName(s, p.memberId)} size="md" tooltip={false} />}
                label={<Text weight="semibold">{name(p.memberId)}</Text>}
                description={
                  <VStack gap={1}>
                    <Text hasTabularNumbers><span key={p.paidMinor} className="budget-tick">Paid {fmt(p.paidMinor)}</span></Text>
                    <ProgressBar
                      label={`${name(p.memberId)}: paid against fair share`}
                      isLabelHidden
                      value={p.paidMinor}
                      max={Math.max(p.paidMinor, p.partMinor, 1)}
                      variant="neutral"
                      marks={p.partMinor && p.paidMinor > p.partMinor ? [{ value: p.partMinor, label: "Fair share" }] : undefined}
                    />
                    <Text type="supporting" color="secondary" hasTabularNumbers textWrap="pretty">
                      {`Fair share ${fmt(p.partMinor)}`}
                      {p.vsUsualMinor ? ` · ${fmt(Math.abs(p.vsUsualMinor))} ${p.vsUsualMinor > 0 ? "more" : "less"} than usual` : p.vsUsualMinor === 0 ? " · about usual" : ""}
                    </Text>
                  </VStack>
                }
                endContent={
                  p.aheadMinor === 0 ? <Badge variant="neutral" label="Even" /> :
                  p.aheadMinor > 0 ? <Badge variant="success" label={`${fmt(p.aheadMinor)} ahead`} /> :
                  <Badge variant="warning" label={`${fmt(-p.aheadMinor)} to even`} />
                }
              />
            ))}
          </List>
        )}

        {!draft && lines.length > 0 && (
          <VStack gap={1}>
            <Text type="label" color="secondary">Not the usual</Text>
            {lines.slice(0, 3).map((l) => (
              <HStack key={l.title} justify="between" gap={2}>
                <Text>{l.title}</Text>
                <Text hasTabularNumbers className={l.vsUsualMinor! > 0 ? "money-neg" : "money-pos"}>
                  {fmt(l.totalMinor)} · {l.vsUsualMinor! > 0 ? "+" : "−"}{fmt(Math.abs(l.vsUsualMinor!))}
                </Text>
              </HStack>
            ))}
          </VStack>
        )}

        {!draft && (
          <HStack gap={2} wrap="wrap">
            <Button variant="secondary" label="Add a cost" icon={<Icon icon={glyph("plus")} />} onClick={() => add("expense", { spaceId: sp.id })} />
            {place === "today" && <Button variant="ghost" label="All costs" href={`/app/space?id=${sp.id}&tab=money`} />}
          </HStack>
        )}
      </VStack>
    </Card>
  );
}
