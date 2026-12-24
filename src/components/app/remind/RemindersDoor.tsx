"use client";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { fmtFarDate, todayISO } from "@/lib/dates";
import { groupReminders } from "@/lib/domain/remind";
import { tr } from "@/lib/i18n";
import type { Task } from "@/lib/store";

/** The way to the long-term reminders from Calendar and a space's to-dos: what comes next, or what they are for. */
export function RemindersDoor({ tasks, onOpen }: { tasks: Task[]; onOpen?: () => void }) {
  const today = todayISO();
  const { up, later } = groupReminders(tasks, today);
  const next = up[0] ?? later[0];
  const line = next?.due ? tr("Next: {title}, {date}", { title: next.title, date: fmtFarDate(next.due, today) }) : tr("Car insurance, check-ups, the passport");
  return (
    <ClickableCard label={`${tr("Don’t forget")}. ${line}`} href="/app/reminders" onClick={onOpen} padding={4} data-testid="reminders-door">
      <HStack gap={3} vAlign="center">
        <Tile hue="purple"><Icon icon={glyph("tag")} /></Tile>
        <VStack gap={0.5} className="grow">
          <Text weight="semibold">{tr("Don’t forget")}</Text>
          <Text type="supporting" color="secondary" textWrap="pretty">{line}</Text>
        </VStack>
        <Icon icon={glyph("arrowRight")} color="secondary" />
      </HStack>
    </ClickableCard>
  );
}
