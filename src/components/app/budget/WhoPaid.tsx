"use client";
import type { CSSProperties } from "react";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Face } from "@/components/ui/Face";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { faceHue } from "@/lib/domain/faceHue";
import { tr } from "@/lib/i18n";
import { ME } from "@/lib/store";
import type { BudgetRead } from "./read";
import { usualText } from "./words";
import "./budget-page.css";

/**
 * Who paid what this month (WCW-089): each person's bar is what they put in, the notch in it is
 * their own part so far. It names who is ahead and never who is behind (WCW-131: no debt words).
 */
export function WhoPaid({ b }: { b: BudgetRead }) {
  const { m, sp, s, fmt, person } = b;
  const people = (m?.people ?? []).filter((p) => sp.members.some((x) => x.id === p.memberId)).sort((x, y) => Number(y.memberId === ME) - Number(x.memberId === ME));
  if (!m || people.length < 2 || !m.spentMinor) return null;
  const most = Math.max(...people.map((p) => Math.max(p.paidMinor, p.partMinor)), 1);
  const ahead = [...people].sort((x, y) => y.aheadMinor - x.aheadMinor)[0];
  const usual = people.find((p) => p.vsUsualMinor);
  const sentence = ahead.aheadMinor <= 0
    ? tr("Even on this month’s costs.")
    : ahead.memberId === ME ? tr("You’re {amount} ahead on these costs.", { amount: fmt(ahead.aheadMinor) }) : tr("{name} is {amount} ahead on these costs.", { name: person(ahead.memberId), amount: fmt(ahead.aheadMinor) });
  return (
    <Card padding={4} data-testid="budget-people">
      <VStack gap={3}>
        <Text weight="semibold" hasTabularNumbers textWrap="pretty">{sentence}</Text>
        <VStack gap={3} role="list" aria-label={tr("Who paid what")}>
          {people.map((p) => (
            <HStack key={p.memberId} role="listitem" gap={3} vAlign="center" data-face={faceHue(s.spaces, ME, p.memberId)} style={{ "--paid": p.paidMinor / most, "--part": p.partMinor / most } as CSSProperties}>
              <Face s={s} id={p.memberId} size="md" tooltip={false} />
              <VStack gap={1} className="grow">
                <HStack gap={2} justify="between" vAlign="center">
                  <Text weight="semibold">{person(p.memberId)}</Text>
                  <Text weight="semibold" hasTabularNumbers><RollingNumber value={fmt(p.paidMinor)} /></Text>
                </HStack>
                <span className="who-bar" aria-hidden><span /></span>
                <Text type="supporting" color="secondary" hasTabularNumbers>{m.isPast ? tr("part: {amount}", { amount: fmt(p.partMinor) }) : tr("part so far: {amount}", { amount: fmt(p.partMinor) })}</Text>
              </VStack>
            </HStack>
          ))}
        </VStack>
        {usual && <Text type="supporting" color="secondary" hasTabularNumbers textWrap="pretty">{usualText(usual.memberId === ME ? null : person(usual.memberId), fmt(Math.abs(usual.vsUsualMinor!)), usual.vsUsualMinor! > 0)}</Text>}
      </VStack>
    </Card>
  );
}
