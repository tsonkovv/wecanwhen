"use client";
/**
 * What an hour together cost (WCW-217): this month's finished plans and what was paid for them.
 * For everyone in the space at once; it never says who paid more.
 */
import { useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SectionHeader } from "@/components/ui/kit";
import { todayISO } from "@/lib/dates";
import { hourRecap, perHour } from "@/lib/domain/costsTogether";
import { monthOf } from "@/lib/domain/budget";
import { formatMoney } from "@/lib/domain/money";
import { loadKept } from "@/lib/kept";
import { formatLocale, tr } from "@/lib/i18n";
import type { Space, State } from "@/lib/store";

const SHOWN = 5;
const num = (n: number) => new Intl.NumberFormat(formatLocale(), { maximumFractionDigits: 1 }).format(n);

export function HoursCard({ s, sp }: { s: State; sp: Space }) {
  const [now] = useState(() => Date.now());
  const [log] = useState(loadKept);
  if (sp.members.length < 2) return null;
  const month = monthOf(todayISO());
  const r = hourRecap(s.events, s.expenses, sp.id, month, now, (id) => log[id]?.a === "missed" || log[id]?.a === "moved");
  if (!r) return null;
  const fmt = (minor: number) => formatMoney({ amountMinor: minor, currency: r.currency }, formatLocale());
  const most = Math.max(...r.rows.map((x) => x.hours));
  const name = new Date(`${month}-15T12:00:00`).toLocaleDateString(formatLocale(), { month: "long" });
  const title = tr("Your {month} together", { month: name });
  return (
    <VStack gap={3} data-testid="hours-card">
      <SectionHeader title={title.charAt(0).toLocaleUpperCase(formatLocale()) + title.slice(1)} />
      <Card padding={4}>
        <VStack gap={4}>
          <VStack gap={1}>
            <Heading level={3} type="display-3">{tr("{amount} an hour", { amount: fmt(r.perHourMinor) })}</Heading>
            <Text color="secondary" hasTabularNumbers>{tr("{h} h together for {amount}", { h: num(r.hours), amount: fmt(r.minor) })}</Text>
          </VStack>
          <VStack gap={3}>
            {r.rows.slice(0, SHOWN).map((x) => (
              <VStack key={x.id} gap={1}>
                <HStack gap={2} vAlign="end" justify="between">
                  <StackItem size="fill"><Text weight="semibold">{x.title}</Text></StackItem>
                  <Text type="supporting" color="secondary" hasTabularNumbers className="no-shrink">{`${tr("{h} h", { h: num(x.hours) })} · ${x.minor ? tr("{amount} an hour", { amount: fmt(perHour(x.minor, x.hours)) }) : tr("no cost")}`}</Text>
                </HStack>
                <ProgressBar label={x.title} isLabelHidden value={x.hours} max={most} />
              </VStack>
            ))}
          </VStack>
          <Text type="supporting" color="secondary">{tr("The bars are hours. Only plans and what was paid for them count, never rent or shopping.")}</Text>
        </VStack>
      </Card>
    </VStack>
  );
}
