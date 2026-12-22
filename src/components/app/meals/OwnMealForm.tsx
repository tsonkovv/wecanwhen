"use client";
/** One of the space's own meals: a name, ingredients one per line, and how to cook it if you like. */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useUndoToast } from "@/components/ui/kit";
import { readIngredients, writeIngredients } from "@/lib/domain/meals";
import { formatLocale, useI18n } from "@/lib/i18n";
import { foodName, knownFoods } from "@/lib/meals";
import { haptic } from "@/lib/prefs";
import { actions, type Space, type State } from "@/lib/store";

export function OwnMealForm({ s, space, id, onDone }: { s: State; space: Space; id?: string; onDone: () => void }) {
  const { tr } = useI18n();
  const undo = useUndoToast();
  const old = s.mealTemplates.find((t) => t.id === id);
  const [title, setTitle] = useState(old?.title ?? "");
  const [serves, setServes] = useState(old?.serves ?? Math.min(20, Math.max(1, space.members.length)));
  const [text, setText] = useState(() => (old ? writeIngredients(old.ingredients, old.serves, foodName, formatLocale()) : ""));
  const [method, setMethod] = useState(old?.method ?? "");
  const [err, setErr] = useState("");
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) { setErr(tr("Give the meal a name.")); haptic("error"); return; }
        actions.saveMealTemplate({ id, spaceId: space.id, title: title.trim().slice(0, 80), serves, ingredients: readIngredients(text, serves, knownFoods()), ...(method.trim() ? { method: method.trim().slice(0, 1000) } : {}) });
        haptic("success");
        onDone();
        undo(tr("Saved “{title}”", { title: title.trim() }));
      }}
    >
      <VStack gap={4}>
        <Heading level={2}>{old ? tr("Change the meal") : tr("Your own meal")}</Heading>
        <TextInput label={tr("Name")} value={title} onChange={(v) => { setTitle(v); setErr(""); }} placeholder={tr("Grandma’s soup")} hasAutoFocus={!old} autoComplete="off" status={err ? { type: "error", message: err } : undefined} />
        <NumberInput label={tr("Amounts are for how many portions?")} value={serves} onChange={setServes} min={1} max={20} isIntegerOnly hasNumberSteppers />
        <TextArea label={tr("Ingredients")} description={tr("One per line, with an amount if you know it.")} value={text} onChange={setText} rows={6} placeholder={tr("500 g potatoes\n2 onions\nsour cream")} />
        <TextArea label={tr("How to cook it")} isOptional value={method} onChange={setMethod} rows={3} />
        <Button type="submit" variant="primary" size="lg" width="100%" label={tr("Save meal")} />
        {old && <Button variant="ghost" width="100%" label={tr("Delete this meal")} onClick={() => { const back = actions.deleteMealTemplate(old.id); onDone(); undo(tr("Deleted “{title}”", { title: old.title }), back); }} />}
      </VStack>
    </form>
  );
}
