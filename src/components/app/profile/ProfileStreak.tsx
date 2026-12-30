"use client";
/** Your logging streak on your profile (WCW-223): how long it runs and the stamps it earned, opening the whole card. */
import { useState } from "react";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { headWords, LogSheet } from "@/components/today/LogStreak";
import { Stamp } from "@/components/ui/Stamp";
import { todayISO } from "@/lib/dates";
import { nextReward, REWARDS, type Reward } from "@/lib/domain/logStreak";
import { TOGETHER_SCORE } from "@/lib/domain/scoreFlag";
import { tr } from "@/lib/i18n";
import { looked, useLogStreak } from "@/lib/logDays";
import { logOwner } from "@/lib/logWatch";
import { haptic } from "@/lib/prefs";
import { pressable } from "@/lib/press";
import type { State } from "@/lib/store";

export function ProfileStreak({ s }: { s: State }) {
  const today = todayISO(), who = logOwner(s);
  const st = useLogStreak(who, today);
  const [open, setOpen] = useState(false);
  const [landed, setLanded] = useState<Reward | undefined>();
  const have = REWARDS.filter((r) => st.earned[r.at]);
  const next = nextReward(st);
  // The last two you earned and the one you are on the way to, held like a small hand of cards.
  const hand = [...have.slice(next ? -2 : -3).map((r) => ({ id: r.id, inked: 1 })), ...(next ? [{ id: next.id, inked: st.days / next.at }] : [])];
  return (
    <>
      <button type="button" className="profile-streak" {...pressable} data-testid="profile-streak" onClick={() => { haptic("select"); setLanded(st.fresh); setOpen(true); looked(who); }}>
        <VStack gap={0} className="grow">
          <Text weight="semibold">{headWords(st)}</Text>
          <Text type="supporting" color="secondary" hasTabularNumbers>{TOGETHER_SCORE && st.fresh ? tr("New stamp") : tr("{n} of {total} stamps", { n: have.length, total: REWARDS.length })}</Text>
        </VStack>
        <span className="profile-hand" aria-hidden>{hand.map((h) => <Stamp key={h.id} id={h.id} inked={h.inked} />)}</span>
        <Icon icon="chevronRight" color="secondary" />
      </button>
      <LogSheet st={st} today={today} landed={landed} isOpen={open} onOpenChange={setOpen} />
    </>
  );
}
