"use client";
/**
 * Calendar import on Today (WCW-198): one quiet card for people who already keep a
 * calendar or rota. Optional and closable; it never stands in front of a link answer,
 * the overlap or a first plan. Shown until something is imported or the card is closed,
 * first when setup said "I use a calendar app", otherwise only before any time is marked.
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Fold } from "@/components/ui/Fold";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { CALENDAR_IMPORT } from "@/lib/calendarImportFlag";
import { tr } from "@/lib/i18n";
import { HIDDEN_KEY, HINT_KEY, setFlag, useFlag, useImports } from "@/lib/importStore";
import { haptic } from "@/lib/prefs";

export function ImportPrompt(props: { markedTime: boolean }) {
  return <Fold>{useCard(props)}</Fold>;
}

/** The card, or null when there is nothing to show; Fold sees to how it comes and goes. */
function useCard({ markedTime }: { markedTime: boolean }) {
  const imports = useImports();
  const hidden = useFlag(HIDDEN_KEY);
  const hint = useFlag(HINT_KEY);
  const undoToast = useUndoToast();
  if (!CALENDAR_IMPORT || hidden || imports.length > 0 || (!hint && markedTime)) return null;
  const close = () => {
    haptic("soft");
    setFlag(HIDDEN_KEY, true);
    undoToast(tr("Hidden. Import a calendar any time from Find time."), () => setFlag(HIDDEN_KEY, false));
  };
  return (
    <Card padding={4} elevation="low" data-testid="import-prompt">
      {/* The button has the whole width of the card: between the tile and the X its words were cut (WCW-253). */}
      <VStack gap={3}>
        <HStack gap={3} vAlign="start">
          <Tile hue="blue"><Icon icon={glyph("calendar")} /></Tile>
          <StackItem size="fill">
            <VStack gap={0.5}>
              <Text weight="semibold">{tr("Already use a calendar or a rota?")}</Text>
              <Text color="secondary" textWrap="pretty">{tr("Bring in when you’re busy from Google, Apple, Outlook or a rota file. Only busy times are kept, never what they are.")}</Text>
            </VStack>
          </StackItem>
          <IconButton size="md" variant="ghost" label={tr("Hide this card")} icon={<Icon icon={glyph("x")} />} onClick={close} data-testid="import-prompt-hide" />
        </HStack>
        <Button variant="secondary" width="100%" label={tr("Bring in my calendar")} href="/app/import" />
      </VStack>
    </Card>
  );
}
