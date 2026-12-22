"use client";
/**
 * WeCanEat (WCW-212): the week's dinners in one shared space. Each day says whether everyone is free
 * in the evening; a tap picks a meal, which becomes a plan in the calendar. One button turns the
 * week into a shopping list. Everything here belongs to the space and is seen only by its people.
 */
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { FormSheet } from "@/components/ui/FormSheet";
import { glyph } from "@/components/ui/glyph";
import { PageHeader, SectionHeader, Tile, useUndoToast } from "@/components/ui/kit";
import { addDays, fmtDateLong, fmtRange, fmtTimeRange, fmtWeekdayShort, todayISO, weekDays } from "@/lib/dates";
import { costEstimate, kcalEstimate, totalPortions, unlisted, type Meal } from "@/lib/domain/meals";
import { canPlanMeal, canSaveOwnMeal, FREE_MEALS_PER_WEEK, MEALS } from "@/lib/domain/mealFlag";
import { formatMoney } from "@/lib/domain/money";
import { formatLocale, useI18n } from "@/lib/i18n";
import { enableMeals, freeEvenings, mealCountNote, mealDay, mealsBetween, ownMeals, plannedInWeek } from "@/lib/meals";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { PRO_PREVIEW, useHasPro } from "@/lib/pro";
import { spaceLabel } from "@/lib/spaceName";
import { actions, useAppState, type Space, type State } from "@/lib/store";
import { MealSheet } from "./MealSheet";
import { OwnMealForm } from "./OwnMealForm";
import { PickMeal } from "./PickMeal";
import { ShopSheet } from "./ShopSheet";
import "./meals.css";

export function MealsScreen() {
  const s = useAppState()!;
  const { tr } = useI18n();
  const asked = useSearchParams().get("space");
  const prefs = usePrefs();
  const shared = s.spaces.filter((x) => x.kind !== "personal");
  const [picked, setPicked] = useState<string | null>(null);
  const want = picked ?? asked ?? s.activeSpaceId;
  const space = shared.find((x) => x.id === want) ?? shared.find((x) => x.members.length > 1) ?? shared[0];

  if (!MEALS) {
    return <Card variant="muted"><EmptyState title={tr("Meals isn’t available yet")} description={tr("We’re still testing it.")} actions={<Button variant="primary" label={tr("Today")} href="/app" />} /></Card>;
  }
  if (!space) {
    return (
      <VStack gap={5}>
        <PageHeader title={tr("Meals")} />
        <Card variant="muted"><EmptyState title={tr("You need a shared space first")} description={tr("Meals plans dinners with the people in a space.")} actions={<Button variant="primary" label={tr("Create a space")} href="/app/spaces" />} /></Card>
      </VStack>
    );
  }
  return (
    <VStack gap={5}>
      <VStack gap={3}>
        <HStack><Button variant="ghost" label={spaceLabel(space)} href={`/app/space?id=${space.id}`} icon={<Icon icon="chevronLeft" />} /></HStack>
        <PageHeader eyebrow="WeCanEat · beta" title={tr("Meals")} subtitle={tr("Dinner on evenings you share")} />
      </VStack>
      {shared.length > 1 && (
        <HStack gap={2} className="scroll-row" role="group" aria-label={tr("Space")}>
          {shared.map((x) => <ToggleButton key={x.id} label={spaceLabel(x)} isPressed={x.id === space.id} onPressedChange={() => setPicked(x.id)}>{spaceLabel(x)}</ToggleButton>)}
        </HStack>
      )}
      {prefs.meals ? <Week key={space.id} s={s} space={space} /> : <Intro />}
    </VStack>
  );
}

/** What it does and who sees it, before anything is on. */
function Intro() {
  const { tr } = useI18n();
  const note = mealCountNote();
  return (
    <Card padding={4} data-testid="meals-intro">
      <VStack gap={4}>
        <List aria-label={tr("What Meals does")} edge="flush">
          <ListItem startContent={<Tile hue="green"><Icon icon={glyph("calendarCheck")} /></Tile>} label={<Text weight="semibold">{tr("Pick a dinner for a free evening")}</Text>} description={<Text type="supporting" color="secondary">{tr("It goes in the calendar like any plan.")}</Text>} />
          <ListItem startContent={<Tile hue="blue"><Icon icon={glyph("cart")} /></Tile>} label={<Text weight="semibold">{tr("Get one shopping list")}</Text>} description={<Text type="supporting" color="secondary">{tr("Each ingredient once, for everyone’s portions.")}</Text>} />
          <ListItem startContent={<Tile hue="orange"><Icon icon={glyph("coins")} /></Tile>} label={<Text weight="semibold">{tr("Cook together and split the cost")}</Text>} description={<Text type="supporting" color="secondary">{tr("By portions, with your other shared costs.")}</Text>} />
        </List>
        <Text type="supporting" color="secondary">{tr("Only people in the space see its meals. You can download or delete them here at any time.")}{note && ` ${note}`}</Text>
        <Button variant="primary" size="lg" width="100%" label={tr("Turn on Meals")} onClick={enableMeals} />
        <Text type="supporting" color="secondary">{tr("Beta: it may change. It turns on for you on this device; the others choose for themselves.")}</Text>
      </VStack>
    </Card>
  );
}

function Week({ s, space }: { s: State; space: Space }) {
  const { tr, trn } = useI18n();
  const prefs = usePrefs();
  const undo = useUndoToast();
  const pro = useHasPro(space.id) || PRO_PREVIEW;
  const [today] = useState(todayISO);
  const [week, setWeek] = useState(today);
  const [picking, setPicking] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [shopping, setShopping] = useState(false);
  const [writing, setWriting] = useState<string | "new" | null>(null);
  const [wiping, setWiping] = useState(false);

  const days = weekDays(week);
  const free = freeEvenings(s, space, week);
  const meals = mealsBetween(s, space.id, days[0], days[6]);
  // One main action on the screen: the next shared evening without a dinner.
  const firstFree = days.find((d) => d >= today && free.has(d) && !meals.some((m) => mealDay(s, m) === d));
  const toBuy = meals.filter((m) => unlisted(m) > 0);
  const own = ownMeals(s, space.id);
  const currency = s.budgets.find((b) => b.spaceId === space.id)?.currency ?? s.profile.currency;
  const money = (minor: number) => formatMoney({ amountMinor: minor, currency }, formatLocale());
  const guess = (m: Meal) => costEstimate(m, currency, s.meals, s.expenses);
  const guesses = meals.filter((m) => !m.cookedAt || !m.expenseId).map(guess);
  const known = guesses.filter((g) => g !== null);
  const meal = s.meals.find((m) => m.id === open);
  const ownGate = canSaveOwnMeal(pro);
  const pickGate = picking ? canPlanMeal(plannedInWeek(s, space.id, picking), pro) : null;

  const line = (m: Meal) => {
    const e = s.events.find((x) => x.id === m.eventId);
    const n = totalPortions(m);
    const kcal = prefs.mealKcal ? kcalEstimate(m) : null;
    return [
      e ? fmtTimeRange(e.start, e.end) : tr("Not in the calendar"),
      trn(n, "{n} portion", "{n} portions"),
      kcal ? tr("about {n} kcal each", { n: kcal }) : "",
    ].filter(Boolean).join(" · ");
  };
  const state = (m: Meal) => (m.cookedAt ? tr("Cooked") : unlisted(m) === 0 && m.listed > 0 ? tr("On the list") : "");

  return (
    <VStack gap={5}>
      <Card padding={3}>
        <VStack gap={2}>
          <HStack justify="between" vAlign="center">
            <IconButton size="lg" label={tr("Previous week")} variant="ghost" icon={<Icon icon="chevronLeft" />} onClick={() => setWeek(addDays(week, -7))} />
            <Text weight="semibold" hasTabularNumbers>{week === today ? tr("Next 7 days") : fmtRange(days[0], days[6])}</Text>
            <IconButton size="lg" label={tr("Next week")} variant="ghost" icon={<Icon icon="chevronRight" />} onClick={() => setWeek(addDays(week, 7))} />
          </HStack>
          <List hasDividers aria-label={tr("Dinners this week")} edge="flush">
            {days.flatMap((d) => {
              const here = meals.filter((m) => mealDay(s, m) === d);
              const slot = free.get(d);
              const tile = <Tile hue={slot ? "green" : here.length ? "orange" : "purple"}><span className="meal-day"><small>{fmtWeekdayShort(d)}</small>{Number(d.slice(8))}</span></Tile>;
              if (here.length) {
                return here.map((m) => (
                  <ListItem
                    key={m.id}
                    data-testid="meal-row"
                    startContent={tile}
                    label={<Text weight="semibold">{m.title}</Text>}
                    description={<Text type="supporting" color="secondary" hasTabularNumbers>{line(m)}{state(m) && <> · <strong>{state(m)}</strong></>}</Text>}
                    endContent={<Icon icon="chevronRight" color="secondary" />}
                    onClick={() => setOpen(m.id)}
                  />
                ));
              }
              return [(
                <ListItem
                  key={d}
                  data-testid="empty-day"
                  startContent={tile}
                  label={<Text color={slot ? "primary" : "secondary"}>{slot ? tr("Everyone’s free") : d < today ? tr("No dinner planned") : tr("No shared evening yet")}</Text>}
                  description={slot ? <Text type="supporting" color="secondary" hasTabularNumbers>{fmtTimeRange(slot.start, slot.end)}</Text> : undefined}
                  endContent={d < today ? undefined : slot
                    ? <Button size="md" variant={d === firstFree ? "primary" : "secondary"} label={tr("Pick a meal for {date}", { date: fmtDateLong(d) })} onClick={() => setPicking(d)}>{tr("Pick a meal")}</Button>
                    : <IconButton size="lg" variant="ghost" label={tr("Pick a meal for {date}", { date: fmtDateLong(d) })} icon={<Icon icon={glyph("plus")} />} onClick={() => setPicking(d)} />}
                />
              )];
            })}
          </List>
          {week >= today && free.size === 0 && meals.length === 0 && (
            <HStack justify="between" vAlign="center" gap={3} wrap="wrap">
              <Text type="supporting" color="secondary">{tr("Mark when you’re free to see shared evenings here.")}</Text>
              <Button variant="secondary" size="md" label={tr("Find time")} href="/app/find-time" onClick={() => actions.setActiveSpace(space.id)} />
            </HStack>
          )}
        </VStack>
      </Card>

      {meals.length > 0 && (
        <VStack gap={2}>
          {toBuy.length > 0
            ? <Button variant="primary" size="lg" width="100%" icon={<Icon icon={glyph("cart")} />} label={trn(toBuy.length, "Make a shopping list for {n} meal", "Make a shopping list for {n} meals")} onClick={() => setShopping(true)} />
            : meals.some((m) => m.listed > 0 && !m.cookedAt) && <Button variant="secondary" size="lg" width="100%" icon={<Icon icon={glyph("cart")} />} label={tr("Open the shopping list")} href={`/app/space?id=${space.id}&tab=shopping`} />}
          {prefs.mealCost && guesses.length > 0 && (
            <Text type="supporting" color="secondary" data-testid="week-cost">
              {known.length ? tr("Rough estimate for these days: about {amount}.", { amount: money(known.reduce((n, g) => n + g!.minor, 0)) }) : ""}
              {known.length < guesses.length ? ` ${trn(guesses.length - known.length, "{n} meal has no estimate until you split its cost once.", "{n} meals have no estimate until you split their cost once.")}` : ""}
            </Text>
          )}
        </VStack>
      )}

      <VStack gap={3} as="section" aria-labelledby="own-h">
        <SectionHeader id="own-h" title={tr("Your own meals")} action={ownGate.allowed ? <Button variant="ghost" icon={<Icon icon={glyph("plus")} />} label={tr("Add a meal")} onClick={() => setWriting("new")} /> : undefined} />
        {!ownGate.allowed && <ProLimit spaceId={space.id} title={tr("Your own meals are part of Pro")} />}
        {own.length === 0
          ? <Text color="secondary">{tr("Save the dishes you cook often. Everyone in the space can plan them.")}</Text>
          : (
            <Card padding={0}>
              <List hasDividers aria-label={tr("Your own meals")}>
                {own.map((c) => (
                  <ListItem key={c.source} label={<Text weight="medium">{c.title}</Text>} description={trn(c.ingredients.length, "{n} ingredient", "{n} ingredients")} endContent={<Icon icon={glyph("pencil")} color="secondary" />} onClick={() => setWriting(c.source)} />
                ))}
              </List>
            </Card>
          )}
      </VStack>

      <VStack gap={3} as="section" aria-labelledby="opt-h">
        <SectionHeader id="opt-h" title={tr("Options and your data")} />
        <Card padding={4}>
          <VStack gap={3}>
            <Switch label={tr("Show rough cost")} description={tr("From what you paid last time, or our guess at Czech shop prices.")} value={prefs.mealCost} onChange={(mealCost) => setPrefs({ mealCost })} labelPosition="start" labelSpacing="spread" width="100%" />
            <Switch label={tr("Show rough calories")} description={tr("An estimate per portion of the dish. Not nutrition or health advice.")} value={prefs.mealKcal} onChange={(mealKcal) => setPrefs({ mealKcal })} labelPosition="start" labelSpacing="spread" width="100%" />
            <HStack gap={2} wrap="wrap">
              <Button variant="secondary" icon={<Icon icon={glyph("download")} />} label={tr("Download meals")} onClick={() => saveFile(actions.exportFoodJSON(space.id), "wecanwhen-meals.json")} />
              <Button variant="ghost" icon={<Icon icon={glyph("trash")} />} label={tr("Delete all meals")} onClick={() => setWiping(true)} />
            </HStack>
          </VStack>
        </Card>
      </VStack>

      <FormSheet isOpen={!!picking} onOpenChange={(o) => !o && setPicking(null)} label={tr("Pick a meal")} padding={4}>
        {picking && (pickGate?.allowed
          ? <PickMeal key={picking} s={s} space={space} date={picking} slot={free.get(picking)} onDone={() => setPicking(null)} />
          : <ProLimit spaceId={space.id} title={tr("Free includes {n} meals a week", { n: FREE_MEALS_PER_WEEK })} />)}
      </FormSheet>
      <FormSheet isOpen={!!meal} onOpenChange={(o) => !o && setOpen(null)} label={meal?.title ?? tr("Meal")} padding={4}>
        {meal && <MealSheet key={meal.id} s={s} space={space} meal={meal} currency={currency} onClose={() => setOpen(null)} />}
      </FormSheet>
      <FormSheet isOpen={shopping} onOpenChange={setShopping} label={tr("Shopping list")} padding={4}>
        {shopping && <ShopSheet s={s} space={space} meals={toBuy} onDone={() => setShopping(false)} />}
      </FormSheet>
      <FormSheet isOpen={!!writing} onOpenChange={(o) => !o && setWriting(null)} label={tr("Your own meal")} padding={4}>
        {writing && <OwnMealForm key={writing} s={s} space={space} id={writing === "new" ? undefined : writing} onDone={() => setWriting(null)} />}
      </FormSheet>
      <AlertDialog
        isOpen={wiping}
        onOpenChange={setWiping}
        title={tr("Delete all meals in {space}?", { space: spaceLabel(space) })}
        description={tr("Every meal and your own meals go for everyone in this space, and the dinners leave the calendar. Shopping items and costs stay. This can’t be undone.")}
        actionLabel={tr("Delete all meals")}
        cancelLabel={tr("Cancel")}
        onAction={() => { actions.deleteFoodData(space.id); setWiping(false); undo(tr("All meals deleted")); }}
      />
    </VStack>
  );
}

/** Built for the Free limit; never shown while MEAL_LIMIT_ON is false. */
function ProLimit({ spaceId, title }: { spaceId: string; title: string }) {
  const { tr } = useI18n();
  return <Banner status="info" title={title} description={tr("Pro has no weekly limit. Meals you already planned stay.")} endContent={<Button size="md" variant="secondary" label={tr("See Pro")} href={`/app/pro?space=${spaceId}`} />} />;
}

function saveFile(text: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
