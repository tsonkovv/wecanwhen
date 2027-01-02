"use client";
/**
 * Ideas you can afford (WCW-217): starts from a time everyone is free, then keeps only what fits
 * the hours and the money. Rough prices, said as such. No places, no ads. A tap makes the plan.
 */
import { useState } from "react";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { VStack } from "@astryxdesign/core/VStack";
import { ChipStrip } from "@/components/app/add/Chips";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader } from "@/components/ui/kit";
import { fmtDayShort, fmtTimeRange } from "@/lib/dates";
import { affordable, BUDGETS, hoursFor } from "@/lib/domain/costsTogether";
import { formatMoney, type Currency } from "@/lib/domain/money";
import { haptic } from "@/lib/prefs";
import { formatLocale, tr } from "@/lib/i18n";

export function AffordableIdeas({ w, people, currency, onPick }: { w: { start: number; end: number }; people: number; currency: Currency; onPick: (title: string, hours: number, within: { start: number; end: number }) => void }) {
  const [tier, setTier] = useState(1);
  const fmt = (n: number) => formatMoney({ amountMinor: n * 100, currency }, formatLocale());
  const caps = BUDGETS[currency];
  const forAll = (cap: number) => Math.round((cap / 2) * people);
  const ideas = affordable(w, caps[tier], currency, people);
  return (
    <VStack gap={3} as="section" aria-labelledby="ideas-h" data-testid="affordable">
      <SectionHeader id="ideas-h" title={tr("What you could do")} />
      <Text type="supporting" color="secondary">{`${fmtDayShort(w.start)} · ${fmtTimeRange(w.start, w.end)}. ${tr("Rough prices for {n} people.", { n: people })}`}</Text>
      <ChipStrip>
        <HStack gap={2} role="group" aria-label={tr("How much to spend")}>
          {caps.map((c, i) => <ToggleButton key={c} label={c ? tr("Up to {amount}", { amount: fmt(forAll(c)) }) : tr("For free")} isPressed={tier === i} onPressedChange={() => { haptic("tap"); setTier(i); }} />)}
        </HStack>
      </ChipStrip>
      {ideas.length === 0 ? <Text color="secondary">{tr("Nothing here fits this time. Try another amount.")}</Text> : (
        <Card padding={0}>
          <List hasDividers aria-label={tr("What you could do")}>
            {ideas.map((i) => (
              <ListItem
                key={i.title}
                onClick={() => { haptic("tap"); onPick(tr(i.title), i.hours, hoursFor(i.when, w)); }}
                label={<Text weight="semibold">{tr(i.title)}</Text>}
                description={<Text type="supporting" color="secondary" hasTabularNumbers>{`${tr("about {h} h", { h: i.hours })} · ${i.price ? tr("about {amount}", { amount: fmt(i.price) }) : tr("no cost")}`}</Text>}
                endContent={<Icon icon={glyph("plus")} color="secondary" />}
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
