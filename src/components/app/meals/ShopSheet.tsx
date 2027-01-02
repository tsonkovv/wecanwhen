"use client";
/** What the week's meals need, each thing once, checked against what is already on the list. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@astryxdesign/core/Button";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { useToast } from "@/components/ui/toast";
import { listSteps, qtyText, shoppingLines, type Meal } from "@/lib/domain/meals";
import { formatLocale, useI18n } from "@/lib/i18n";
import { countMeal, foodName } from "@/lib/meals";
import { haptic } from "@/lib/prefs";
import { actions, type Space, type State } from "@/lib/store";

export function ShopSheet({ s, space, meals, onDone }: { s: State; space: Space; meals: Meal[]; onDone: () => void }) {
  const { tr, trn } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const steps = listSteps(shoppingLines(meals, foodName), s.shopping.filter((x) => x.spaceId === space.id && !x.done), formatLocale());
  const add = steps.filter((x) => x.kind !== "have");
  const have = steps.filter((x) => x.kind === "have");
  const n = add.filter((x) => !skip.has(x.line.key)).length;
  const flip = (key: string, on: boolean) => setSkip((v) => { const next = new Set(v); if (on) next.delete(key); else next.add(key); return next; });

  const save = () => {
    const r = actions.listMeals(space.id, meals.map((m) => m.id), foodName, skip);
    onDone();
    if (!r.count) return;
    countMeal("list_generated");
    haptic("success");
    const dismiss = toast({
      body: trn(r.count, "{n} thing is on the shopping list", "{n} things are on the shopping list"),
      uniqueID: "undo",
      endContent: (
        <HStack gap={1}>
          <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { r.undo(); dismiss(); }} />
          <Button label={tr("View")} variant="ghost" size="md" onClick={() => { dismiss(); router.push(`/app/space?id=${space.id}&tab=shopping`); }} />
        </HStack>
      ),
    });
  };
  return (
    <VStack gap={4}>
      <VStack gap={0.5}>
        <Heading level={2}>{tr("Shopping list")}</Heading>
        <Text color="secondary">{tr("Untick what you have at home. Oil, salt and spices are left out.")}</Text>
      </VStack>
      {add.length === 0 && <Text>{have.length ? tr("Everything is on the list already.") : tr("These meals have no ingredients yet.")}</Text>}
      <VStack gap={2} data-testid="shop-lines">
        {add.map((x) => {
          const amount = qtyText(x.line.amount, x.line.unit, formatLocale());
          return (
            <CheckboxInput
              key={x.line.key}
              label={amount ? `${x.line.name} · ${amount}` : x.line.name}
              description={[x.line.meals.join(", "), x.kind === "more" ? tr("on the list already, now {qty}", { qty: x.qty }) : ""].filter(Boolean).join(" · ")}
              value={!skip.has(x.line.key)}
              onChange={(on) => flip(x.line.key, on)}
            />
          );
        })}
      </VStack>
      {have.length > 0 && add.length > 0 && <Text type="supporting" color="secondary">{tr("Already on the list: {items}. Check there is enough.", { items: have.map((x) => x.line.name).join(", ") })}</Text>}
      <Button variant="primary" size="lg" width="100%" label={n ? trn(n, "Add {n} thing to the list", "Add {n} things to the list") : tr("Done")} onClick={save} />
    </VStack>
  );
}
