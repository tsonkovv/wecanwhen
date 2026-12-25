"use client";
/**
 * The split nobody types (WCW-217): a plan already knows its name, its day and who was there, so
 * all it asks for is the amount. "I covered it" shares it between the people who were there; "My
 * treat" is a gift and stays out of the balance. Everything else is one tap away in the full form.
 */
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import type { Added } from "@/components/app/add/AddForms";
import { useAdd } from "@/components/app/add/AddSheet";
import { nameList, personName, turnText } from "@/lib/costsText";
import { fmtDayShort, isoFromMs } from "@/lib/dates";
import { planWithoutCost, wereThere, whoseTurn } from "@/lib/domain/costsTogether";
import { billOf } from "@/lib/domain/bill";
import { useSyncStatus } from "@/lib/cloud/sync";
import { spaceCurrency, splitBetween } from "@/lib/domain/costs";
import { formatMoney, parseAmountMinor, splitEqually } from "@/lib/domain/money";
import { loadSkippedCosts, skipCost } from "@/lib/costsSeen";
import { haptic } from "@/lib/prefs";
import { formatLocale, tr, trn } from "@/lib/i18n";
import { actions, ME, spaceById, type CalEvent, type Space, type State } from "@/lib/store";

/** Whose turn it could be, as a thought and never a rule. Nothing until someone in the space has treated. */
export function TurnHint({ s, sp, among }: { s: State; sp: Space; /** Only these people: the ones who were there. */ among?: string[] }) {
  const turn = whoseTurn(s.expenses.filter((e) => e.spaceId === sp.id), among ?? sp.members.map((m) => m.id));
  if (!turn) return null;
  return (
    <Card variant="green" padding={3} data-testid="turn-hint">
      <VStack gap={0.5}>
        <Text weight="semibold">{turnText(s, turn)}</Text>
        <Text type="supporting" color="secondary">{tr("Only a thought. Any answer is fine.")}</Text>
      </VStack>
    </Card>
  );
}

/** Who shares what a plan cost: the people going, else whoever a cost is split between here. Going counts also for somebody who is on this device only. */
export const planSplit = (plan: CalEvent, sp: Space | undefined, onlyHere: readonly string[]) =>
  wereThere(plan.rsvp, splitBetween(sp?.members ?? [], ME, onlyHere.filter((id) => plan.rsvp?.[id] !== "going")));

export function PlanCostForm({ s, plan, onDone, onMore }: { s: State; plan: CalEvent; onDone: (a: Added) => void; onMore: (amount: string) => void }) {
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState("");
  const { onlyHere } = useSyncStatus();
  const sp = spaceById(s, plan.spaceId);
  if (!sp) return null;
  const there = planSplit(plan, sp, onlyHere);
  const currency = spaceCurrency(s.expenses, sp.id, s.profile.currency);
  const minor = parseAmountMinor(amount);
  const save = (treat: boolean) => {
    if (minor === null || minor <= 0) { haptic("error"); return setErr(minor === null ? tr("Enter an amount like 12,50 or 12.50.") : tr("Enter an amount above zero.")); }
    const cost = {
      spaceId: sp.id, title: plan.title.slice(0, 80), paidBy: ME, currency, totalMinor: minor, date: isoFromMs(plan.start), eventId: plan.id,
      shares: splitEqually(minor, treat ? [ME] : there), ...(treat ? { treat: true } : {}),
    };
    const id = actions.addExpense(cost);
    const a = formatMoney({ amountMinor: minor, currency }, formatLocale());
    onDone({
      message: treat ? tr("“{title}” is your treat", { title: plan.title }) : trn(there.length, "You covered {amount} for {n}", "You covered {amount} for {n}", { amount: a }),
      href: `/app/space?id=${sp.id}&tab=money`, undo: () => actions.deleteExpense(id), landOn: id, receipt: billOf(cost) ? id : undefined,
    });
  };
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(false); }}>
      <VStack gap={4}>
        <HStack gap={3} vAlign="start">
          <Tile hue={hueFor(sp.kind)}><Icon icon={glyph("calendarCheck")} /></Tile>
          <StackItem size="fill">
            <VStack gap={0.5}>
              <Text weight="semibold">{plan.title}</Text>
              <Text type="supporting" color="secondary" data-testid="were-there">{`${fmtDayShort(plan.start)} · ${nameList(there.map((id) => personName(s, id)))}`}</Text>
            </VStack>
          </StackItem>
        </HStack>
        <TurnHint s={s} sp={sp} among={there} />
        <TextInput label={tr("What did it come to?")} value={amount} onChange={(v) => { setAmount(v); setErr(""); }} inputMode="decimal" placeholder={formatMoney({ amountMinor: 0, currency }, formatLocale())} hasAutoFocus autoComplete="off" size="lg" status={err ? { type: "error", message: err } : undefined} />
        <VStack gap={2}>
          <Button type="submit" variant="primary" size="lg" width="100%" label={tr("I covered it")} />
          <Button variant="secondary" size="lg" width="100%" label={tr("My treat")} icon={<Icon icon={glyph("heart")} />} onClick={() => save(true)} />
          <Button variant="ghost" width="100%" label={tr("More options")} onClick={() => { haptic("tap"); onMore(amount); }} />
        </VStack>
      </VStack>
    </form>
  );
}

/** On the Costs tab: the newest finished plan with no cost yet, for three days, once. */
export function PlanCostCard({ s, sp }: { s: State; sp: Space }) {
  const add = useAdd();
  const [now] = useState(() => Date.now());
  const [skipped, setSkipped] = useState(loadSkippedCosts);
  if (sp.members.length < 2) return null;
  const plan = planWithoutCost(s.events.filter((e) => !skipped.includes(e.id)), s.expenses, sp.id, now);
  if (!plan) return null;
  return (
    <Card padding={4} data-testid="plan-cost">
      <VStack gap={3}>
        <VStack gap={0.5}>
          <Text weight="semibold">{plan.title}</Text>
          <Text type="supporting" color="secondary">{`${fmtDayShort(plan.start)} · ${tr("What did it come to?")}`}</Text>
        </VStack>
        <HStack gap={2} wrap="wrap">
          <Button variant="secondary" label={tr("Add what it cost")} onClick={() => add("expense", { spaceId: sp.id, inSpace: true, planId: plan.id })} />
          <Button variant="ghost" label={tr("It cost nothing")} onClick={() => { haptic("soft"); setSkipped(skipCost(plan.id)); }} />
        </HStack>
      </VStack>
    </Card>
  );
}
