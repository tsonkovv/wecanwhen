"use client";
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { VStack } from "@astryxdesign/core/VStack";
import type { IconName } from "@/components/Icon";
import { glyph } from "@/components/ui/glyph";
import { AppScreen, type ScreenName } from "./AppScreen";
import { LandingAstryx } from "./LandingAstryx";

type Who = { k: string; label: string; icon: IconName; title: string; story: string; uses: string[]; screen: ScreenName; alt: string; cta: { label: string; href: string } };

const who: Who[] = [
  {
    k: "couples", label: "Couples", icon: "heart",
    title: "Opposite shifts, same evening off.",
    story: "One of you is on nights, the other works nine to five. Mark your weeks once and WeCanWhen shows the evenings you’re both actually off, then books the date.",
    uses: ["Find time", "Night shifts", "Shared calendar"],
    screen: "today", alt: "WeCanWhen Today screen showing the next time Emma and Jamie are both free, confirmed",
    cta: { label: "Send your partner a link", href: "/t" },
  },
  {
    k: "households", label: "Households", icon: "home",
    title: "The fridge list, without the nagging.",
    story: "One shopping list everyone ticks off from the shop. Chores with a name and a due date, rotating weekly, so nobody has to be the one who reminds.",
    uses: ["Shopping list", "Chores that rotate", "Notes"],
    screen: "home", alt: "WeCanWhen Home space with a shared shopping list",
    cta: { label: "Set up your home", href: "/app" },
  },
  {
    k: "friends", label: "Friends", icon: "users",
    title: "From “we should catch up” to Saturday, 19:00.",
    story: "Put the times people are actually free to a vote. The poll closes on a date, the winner goes in the calendar, and the bill gets split after.",
    uses: ["Polls that close", "Find time", "Split costs"],
    screen: "poll", alt: "WeCanWhen poll for a weekend dinner with live vote counts",
    cta: { label: "Start your group", href: "/app" },
  },
  {
    k: "travel", label: "Trips", icon: "plane",
    title: "Pick the dates. Split the cabin. Stay friends.",
    story: "Find the days everyone can make, then log who paid for the cabin and the fuel. Splits add up to the cent and settle in the fewest payments.",
    uses: ["Find time", "Split costs", "Balances"],
    screen: "split", alt: "WeCanWhen expenses with each person's balance",
    cta: { label: "Plan a trip", href: "/app" },
  },
];

export function Audiences() {
  const [k, setK] = useState(who[0].k);
  const w = who.find((x) => x.k === k) ?? who[0];
  return (
    <LandingAstryx>
      <VStack gap={5}>
        <TabList value={k} onChange={setK} size="lg" overflow="scroll" hasDivider>
          {who.map((x) => <Tab key={x.k} value={x.k} label={x.label} icon={<Icon icon={glyph(x.icon)} />} panelId="lp-who-panel" />)}
        </TabList>
        <Card padding={6} elevation="med">
          <Grid columns={{ minWidth: 280, max: 2 }} gap={8} align="center">
            <VStack gap={4} role="tabpanel" id="lp-who-panel" aria-label={w.label}>
              <Heading level={3} type="display-3" textWrap="balance">{w.title}</Heading>
              <Text type="large" color="secondary" textWrap="pretty">{w.story}</Text>
              <HStack gap={2} wrap="wrap">
                {w.uses.map((u) => <Token key={u} label={u} color="purple" size="lg" />)}
              </HStack>
              <HStack>
                <Button label={w.cta.label} href={w.cta.href} variant="primary" size="lg" endContent={<Icon icon={glyph("arrowRight")} />} />
              </HStack>
            </VStack>
            <AppScreen key={w.screen} name={w.screen} alt={w.alt} className="lp-screen-who" />
          </Grid>
        </Card>
      </VStack>
    </LandingAstryx>
  );
}
