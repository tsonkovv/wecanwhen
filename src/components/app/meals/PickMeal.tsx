"use client";
/** Two short steps in one sheet: which meal, then when and how much. */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { TimeInput } from "@astryxdesign/core/TimeInput";
import { VStack } from "@astryxdesign/core/VStack";
import { asTime } from "@/components/ui/dateTypes";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { clockFormat, fmtDateLong, fmtTimeRange, hhmmFromMs, intervalFrom } from "@/lib/dates";
import { defaultPortions, kcalEstimate, normName, totalPortions } from "@/lib/domain/meals";
import { useI18n } from "@/lib/i18n";
import { builtIn, countMeal, foodName, ownMeals, type MealChoice } from "@/lib/meals";
import { usePrefs } from "@/lib/prefs";
import { notifyMoment } from "@/lib/push";
import { actions, type Space, type State } from "@/lib/store";
import { Portions } from "./Portions";

const HOUR = 3_600_000;

export function PickMeal({ s, space, date, slot, onDone }: { s: State; space: Space; date: string; slot?: { start: number; end: number }; onDone: () => void }) {
  const { tr } = useI18n();
  const prefs = usePrefs();
  const undo = useUndoToast();
  const [q, setQ] = useState("");
  const [choice, setChoice] = useState<MealChoice | null>(null);
  const [portions, setPortions] = useState(() => defaultPortions(space.members.map((m) => m.id)));
  // Dinner starts when everyone is there; two hours unless the evening is shorter.
  const [from, setFrom] = useState(() => (slot ? hhmmFromMs(slot.start) : "18:30"));
  const [to, setTo] = useState(() => (slot ? hhmmFromMs(Math.min(slot.end, slot.start + 2 * HOUR)) : "20:30"));
  const [err, setErr] = useState("");

  const own = ownMeals(s, space.id);
  const typed = q.trim();
  const match = (c: MealChoice) => !typed || normName(c.title).includes(normName(typed));
  const about = (c: MealChoice) => {
    const kcal = prefs.mealKcal ? kcalEstimate(c) : null;
    return [c.ingredients.slice(0, 4).map(foodName).join(", "), kcal ? tr("about {n} kcal each", { n: kcal }) : ""].filter(Boolean).join(" · ");
  };
  const row = (c: MealChoice) => (
    <ListItem key={c.source} label={<Text weight="semibold">{c.title}</Text>} description={about(c)} endContent={<Icon icon="chevronRight" color="secondary" />} onClick={() => setChoice(c)} />
  );

  if (!choice) {
    const mine = own.filter(match);
    const czech = builtIn().filter(match);
    const exact = [...mine, ...czech].some((c) => normName(c.title) === normName(typed));
    return (
      <VStack gap={4}>
        <VStack gap={0.5}>
          <Heading level={2}>{tr("Pick a meal")}</Heading>
          <Text color="secondary" hasTabularNumbers>{fmtDateLong(date)}{slot ? ` · ${tr("everyone free {time}", { time: fmtTimeRange(slot.start, slot.end) })}` : ""}</Text>
        </VStack>
        <TextInput label={tr("Search or type your own")} value={q} onChange={setQ} placeholder={tr("Goulash, pizza, soup…")} autoComplete="off" enterKeyHint="search" />
        {typed && !exact && (
          <Button variant="secondary" width="100%" label={tr("Plan “{meal}”", { meal: typed })} onClick={() => setChoice({ source: "", title: typed.slice(0, 80), ingredients: [] })} />
        )}
        {mine.length > 0 && <VStack gap={1}><Heading level={3}>{tr("Your own meals")}</Heading><List hasDividers edge="flush">{mine.map(row)}</List></VStack>}
        {czech.length > 0 && <VStack gap={1}><Heading level={3}>{tr("Czech favourites")}</Heading><List hasDividers edge="flush">{czech.map(row)}</List></VStack>}
      </VStack>
    );
  }

  const plan = () => {
    const iv = intervalFrom(date, from, to);
    if (to <= from || !(iv.end > iv.start)) return setErr(tr("End after it starts."));
    if (!totalPortions({ portions })) return setErr(tr("Give at least one person a portion first."));
    const id = actions.planMeal({ spaceId: space.id, title: choice.title, source: choice.source || undefined, ingredients: choice.ingredients, portions, ...iv });
    countMeal("meal_planned");
    celebrate(document.activeElement);
    notifyMoment("plan");
    onDone();
    undo(tr("“{title}” is in the calendar", { title: choice.title }), () => { actions.deleteMeal(id); });
  };
  return (
    <VStack gap={4}>
      <HStack><Button variant="ghost" label={tr("Other meals")} icon={<Icon icon="chevronLeft" />} onClick={() => { setChoice(null); setErr(""); }} /></HStack>
      <VStack gap={0.5}>
        <Heading level={2}>{choice.title}</Heading>
        <Text color="secondary">{fmtDateLong(date)}</Text>
      </VStack>
      <HStack gap={3}>
        <TimeInput label={tr("From")} value={asTime(from)} onChange={(v) => { if (v) { setFrom(v); setErr(""); } }} width="100%" hourFormat={clockFormat()} />
        <TimeInput label={tr("To")} value={asTime(to)} onChange={(v) => { if (v) { setTo(v); setErr(""); } }} width="100%" hourFormat={clockFormat()} />
      </HStack>
      <Portions s={s} space={space} value={portions} onChange={(p) => { setPortions(p); setErr(""); }} />
      {choice.ingredients.length === 0 && <Text type="supporting" color="secondary">{tr("No ingredients yet, so it adds nothing to the shopping list. Save it under Your own meals to add them.")}</Text>}
      {err && <Text role="alert" weight="semibold">{err}</Text>}
      <Button variant="primary" size="lg" width="100%" label={tr("Plan this dinner")} onClick={plan} />
    </VStack>
  );
}
