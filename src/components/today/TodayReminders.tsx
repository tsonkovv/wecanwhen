"use client";
/**
 * Long-term reminders on Today (WCW-224): only the ones whose time has come, with their box to
 * tick. While all of them rest there is nothing here, which is the point of putting them away.
 * Until there is a first one, a single row says what this is for, with ideas to tap: a suggestion,
 * so it stands after everything that is already yours (WCW-250).
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { IdeaRows } from "@/components/app/add/Chips";
import { IdeaButton } from "@/components/app/remind/Ideas";
import { useReminders } from "@/components/app/remind/rows";
import { useGlide } from "@/components/ui/Glide";
import { GlideCard } from "@/components/ui/GlideCard";
import { glyph } from "@/components/ui/glyph";
import { HoldMenu } from "@/components/ui/ItemMenu";
import { SectionHeader, Tile, useTaskMenu, useTaskRows, useUndoToast } from "@/components/ui/kit";
import { remindOf } from "@/lib/domain/remind";
import { hasMarkedTime } from "@/lib/inviteFirst";
import { tr } from "@/lib/i18n";
import { haptic, setPrefs, usePrefs } from "@/lib/prefs";
import { FIRST_IDEAS, ideaById } from "@/lib/remindText";
import { ME, type State } from "@/lib/store";

export function TodayReminders({ s, today }: { s: State; today: string }) {
  const { up } = useReminders(s, today);
  const row = useTaskRows(s, true);
  const menu = useTaskMenu();
  const glide = useGlide();
  if (up.length) {
    return (
      <VStack gap={3} as="section" aria-labelledby="remind-h">
        <SectionHeader id="remind-h" title={tr("Don’t forget")} action={<Button variant="ghost" label={tr("See all")} href="/app/reminders" />} />
        <GlideCard padding={0}><HoldMenu {...menu}><List hasDividers animatedLayout={glide}>{up.slice(0, 5).map(row)}</List></HoldMenu></GlideCard>
      </VStack>
    );
  }
  return null;
}

/** The first ideas, for someone already using the app who has none yet. Put away, it stays away. */
export function RemindIdeas({ s }: { s: State }) {
  const { remindIdeasOff } = usePrefs();
  const undo = useUndoToast();
  if (remindIdeasOff || !hasMarkedTime(s.availability, ME) || s.tasks.some((t) => remindOf(t))) return null;
  const away = () => { haptic("soft"); setPrefs({ remindIdeasOff: true }); undo(tr("Put away. Don’t forget is under Add and Calendar."), () => setPrefs({ remindIdeasOff: false })); };
  return (
    <Card padding={4} data-testid="remind-start">
      <VStack gap={3}>
        <HStack gap={3} vAlign="start">
          <Tile hue="purple"><Icon icon={glyph("tag")} /></Tile>
          <VStack gap={0.5} className="grow">
            <Text weight="semibold">{tr("What’s easy to forget?")}</Text>
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("Put it here once. It stays quiet for months and shows up in time.")}</Text>
          </VStack>
          <IconButton label={tr("Not now")} variant="ghost" size="lg" icon={<Icon icon={glyph("x")} />} onClick={away} className="remind-start-x" />
        </HStack>
        <IdeaRows label={tr("Ideas")} rows={2}>
          {FIRST_IDEAS.slice(0, 6).map((id) => <IdeaButton key={id} idea={ideaById(id)!} />)}
        </IdeaRows>
      </VStack>
    </Card>
  );
}
