"use client";
/**
 * "Robin got dinner" (WCW-217): the people who were covered get a thank-you to tap, not a bill.
 * No amount and no "you owe": the exact share is in the cost itself.
 */
import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { avatarSrc } from "@/lib/avatars";
import { personName } from "@/lib/costsText";
import { loadSkippedThanks, skipThanks } from "@/lib/costsSeen";
import { toThank } from "@/lib/domain/costsTogether";
import { haptic } from "@/lib/prefs";
import { tr } from "@/lib/i18n";
import { actions, ME, memberAvatar, spaceById, type State } from "@/lib/store";

export function ThanksCard({ s, today }: { s: State; today: string }) {
  const [skipped, setSkipped] = useState(loadSkippedThanks);
  const [said, setSaid] = useState<string | null>(null);
  const members = (id: string) => spaceById(s, id)?.members.map((m) => m.id) ?? [];
  const c = (said ? s.expenses.find((e) => e.id === said) : undefined) ?? toThank(s.expenses.filter((e) => !skipped.includes(e.id)), ME, today, members);
  if (!c) return null;
  const name = personName(s, c.paidBy);
  const done = said === c.id;
  return (
    <Card padding={4} elevation="low" data-testid="thanks-card">
      <HStack gap={3} vAlign="start">
        <Avatar name={name} src={avatarSrc(memberAvatar(s, c.paidBy))} size="md" tooltip={false} />
        <StackItem size="fill">
          <VStack gap={3}>
            <VStack gap={0.5} role="status">
              <Text weight="semibold" textWrap="pretty">{c.treat ? tr("“{title}” is {name}’s treat", { title: c.title, name }) : tr("{name} covered “{title}”", { title: c.title, name })}</Text>
              <Text type="supporting" color="secondary">{done ? tr("{name} will see your thanks.", { name }) : tr("Nothing to do. A thank-you is one tap.")}</Text>
            </VStack>
            {!done && <HStack><Button variant="secondary" label={tr("Say thanks")} icon={<Icon icon={glyph("heart")} />} onClick={() => { haptic("success"); setSaid(c.id); actions.thankFor(c.id, true); }} /></HStack>}
          </VStack>
        </StackItem>
        <IconButton label={done ? tr("Close") : tr("Not now")} icon={<Icon icon={glyph("x")} />} variant="ghost" size="md" onClick={() => { haptic("soft"); setSaid(null); setSkipped(skipThanks(c.id)); }} />
      </HStack>
    </Card>
  );
}
