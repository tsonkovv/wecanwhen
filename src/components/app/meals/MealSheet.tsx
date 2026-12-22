"use client";
/** One dinner, in the order it happens: who eats, who cooks and how, cooked, then the cost. */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { celebrate } from "@/lib/celebrate";
import { photoSpaces } from "@/lib/cloud/dayPhotos";
import { fmtDateLong, fmtTimeRange, todayISO } from "@/lib/dates";
import { costEstimate, FOODS, kcalEstimate, portionWeights, qtyText, totalPortions, unlisted, type Meal } from "@/lib/domain/meals";
import { formatMoney, parseAmountMinor, splitByWeights, type Currency } from "@/lib/domain/money";
import { formatLocale, useI18n } from "@/lib/i18n";
import { countMeal, foodName, mealDay, methodOf } from "@/lib/meals";
import { haptic, isOn, usePrefs } from "@/lib/prefs";
import { ActionError, actions, ME, memberName, type Space, type State } from "@/lib/store";
import { Portions } from "./Portions";

export function MealSheet({ s, space, meal: m, currency, onClose }: { s: State; space: Space; meal: Meal; currency: Currency; onClose: () => void }) {
  const { tr, trc } = useI18n();
  const prefs = usePrefs();
  const undo = useUndoToast();
  const day = mealDay(s, m);
  const event = s.events.find((e) => e.id === m.eventId);
  const n = totalPortions(m);
  const kcal = prefs.mealKcal ? kcalEstimate(m) : null;
  const guess = prefs.mealCost ? costEstimate(m, currency, s.meals, s.expenses) : null;
  const method = methodOf(s, m);
  const who = (id: string) => (id === ME ? trc("person", "You") : memberName(s, id));
  const cost = s.expenses.find((e) => e.id === m.expenseId);
  const money = (minor: number, c = currency) => formatMoney({ amountMinor: minor, currency: c }, formatLocale());
  const today = todayISO();

  const cooked = () => {
    actions.editMeal(m.id, { cookedAt: Date.now() });
    countMeal("cooked");
    celebrate(document.activeElement);
    undo(tr("Cooked: {meal}. Enjoy!", { meal: m.title }), () => actions.editMeal(m.id, { cookedAt: undefined }));
  };
  return (
    <VStack gap={5}>
      <VStack gap={0.5}>
        <Heading level={2}>{m.title}</Heading>
        <Text color="secondary" hasTabularNumbers>{fmtDateLong(day)}{event ? ` · ${fmtTimeRange(event.start, event.end)}` : ` · ${tr("Not in the calendar")}`}</Text>
        {(kcal || guess) && (
          <Text type="supporting" color="secondary" data-testid="meal-estimate">
            {tr("Rough estimate: {what}", { what: [kcal ? tr("about {n} kcal each", { n: kcal }) : "", guess ? tr("about {amount} in all", { amount: money(guess.minor) }) : ""].filter(Boolean).join(", ") })}
          </Text>
        )}
      </VStack>

      {!m.cookedAt && <Portions s={s} space={space} value={m.portions} onChange={(portions) => actions.editMeal(m.id, { portions })} />}
      {!m.cookedAt && m.listed > 0 && unlisted(m) > 0 && <Text type="supporting" color="secondary">{tr("More portions than on the shopping list. Make the list again to add the difference.")}</Text>}

      <VStack gap={2}>
        <Text type="label" id="cooks-l">{tr("Who’s cooking")}</Text>
        <HStack gap={2} wrap="wrap" role="group" aria-labelledby="cooks-l">
          {space.members.map((p) => {
            const on = !!m.cooks?.includes(p.id);
            return <ToggleButton key={p.id} label={who(p.id)} isPressed={on} onPressedChange={() => { haptic("tap"); const next = on ? m.cooks!.filter((x) => x !== p.id) : [...(m.cooks ?? []), p.id]; actions.editMeal(m.id, { cooks: next.length ? next : undefined }); }} />;
          })}
        </HStack>
      </VStack>

      {m.ingredients.length > 0 && n > 0 && (
        <VStack gap={1}>
          <Heading level={3}>{tr("Ingredients")}</Heading>
          <Text hasTabularNumbers data-testid="meal-ingredients">
            {m.ingredients.map((i) => [foodName(i), FOODS[i.k ?? ""]?.staple ? "" : qtyText(Math.round(i.qty * n * 10) / 10, i.unit, formatLocale())].filter(Boolean).join(" ")).join(", ")}
          </Text>
        </VStack>
      )}
      {method && <VStack gap={1}><Heading level={3}>{tr("How to cook it")}</Heading><Text>{method}</Text></VStack>}

      {!m.cookedAt ? (
        day <= today && <Button variant="primary" size="lg" width="100%" icon={<Icon icon={glyph("check")} />} label={tr("We cooked it")} onClick={cooked} />
      ) : (
        <VStack gap={3}>
          <HStack gap={2} vAlign="center"><Icon icon={glyph("checkCircle")} /><Text weight="semibold">{tr("Cooked")}</Text></HStack>
          {prefs.mealKcal && (
            <NumberInput
              label={tr("Calories per portion")}
              description={tr("Your own guess, or leave ours. An estimate, not health advice.")}
              units="kcal" isOptional hasClear min={1} max={5000} isIntegerOnly
              value={m.kcal ?? kcal ?? null}
              onChange={(v) => actions.editMeal(m.id, { kcal: typeof v === "number" && v > 0 ? Math.round(v) : undefined })}
            />
          )}
          {day === today && photoSpaces(s).some((x) => x.id === space.id) && <Button variant="secondary" width="100%" icon={<Icon icon={glyph("camera")} />} label={tr("Share it as your photo of the day")} href="/app" />}
        </VStack>
      )}

      {isOn(prefs, "expenses") && space.members.length > 1 && (cost ? (
        <VStack gap={1} data-testid="meal-cost">
          <Heading level={3}>{tr("Cost")}</Heading>
          <Text hasTabularNumbers>{tr("{amount}, paid by {name}", { amount: money(cost.totalMinor, cost.currency), name: who(cost.paidBy) })}</Text>
          <Text type="supporting" color="secondary" hasTabularNumbers>{cost.shares.map((x) => `${who(x.memberId)} ${money(x.amountMinor, cost.currency)}`).join(" · ")}</Text>
          <HStack><Button variant="ghost" label={tr("See shared costs")} href={`/app/space?id=${space.id}&tab=money`} /></HStack>
        </VStack>
      ) : <SplitCost m={m} space={space} currency={currency} who={who} money={money} />)}

      <Button
        variant="ghost" width="100%" icon={<Icon icon={glyph("trash")} />} label={tr("Remove this dinner")}
        onClick={() => { const back = actions.deleteMeal(m.id); onClose(); undo(m.listed > 0 ? tr("Dinner removed. Its shopping items stay on the list.") : tr("Dinner removed"), back); }}
      />
    </VStack>
  );
}

function SplitCost({ m, space, currency, who, money }: { m: Meal; space: Space; currency: Currency; who: (id: string) => string; money: (minor: number) => string }) {
  const { tr } = useI18n();
  const undo = useUndoToast();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [paidBy, setPaidBy] = useState<string>(ME);
  const [err, setErr] = useState("");
  const minor = parseAmountMinor(raw);
  const weights = portionWeights(m).filter((w) => space.members.some((x) => x.id === w.memberId));
  const shares = minor && weights.length ? splitByWeights(minor, weights) : [];
  if (!open) return <Button variant="secondary" size="lg" width="100%" icon={<Icon icon={glyph("coins")} />} label={tr("Split the cost")} onClick={() => setOpen(true)} />;
  return (
    <VStack gap={3} role="group" aria-label={tr("Split the cost")}>
      <Heading level={3}>{tr("Split the cost")}</Heading>
      <TextInput label={tr("What it cost ({currency})", { currency })} value={raw} onChange={(v) => { setRaw(v); setErr(""); }} inputMode="decimal" hasAutoFocus autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
      <Selector label={tr("Paid by")} value={paidBy} onChange={(v) => v && setPaidBy(v)} options={space.members.map((x) => ({ value: x.id, label: who(x.id) }))} presentation="adaptive" />
      {shares.length > 0 && <Text type="supporting" color="secondary" hasTabularNumbers aria-live="polite">{tr("By portions: {shares}", { shares: shares.map((x) => `${who(x.memberId)} ${money(x.amountMinor)}`).join(" · ") })}</Text>}
      <Button
        variant="primary" size="lg" width="100%" label={minor ? tr("Split {amount}", { amount: money(minor) }) : tr("Split the cost")}
        onClick={() => {
          if (!minor) { setErr(tr("Enter what it cost.")); haptic("error"); return; }
          try {
            const back = actions.splitMeal(m.id, minor, paidBy, currency);
            haptic("success");
            undo(tr("Cost split"), back);
          } catch (e) { setErr(e instanceof ActionError ? e.message : tr("Something went wrong. Try again in a moment.")); }
        }}
      />
    </VStack>
  );
}
