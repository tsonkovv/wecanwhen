"use client";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { tr } from "@/lib/i18n";
import { useEntitledSpaces } from "@/lib/pro";

/** Whether your phone speaks up too: alerts for these are Pro (WCW-D137), Today and the phone's own calendar are free. */
export function AlertsNote() {
  const pro = useEntitledSpaces().size > 0;
  return (
    <HStack gap={2} vAlign="start">
      <Icon icon={glyph("bell")} color="secondary" />
      <VStack gap={1} hAlign="start">
        <Text type="supporting" color="secondary" textWrap="pretty">{pro ? tr("Your phone tells you too, when alerts are on.") : tr("With Pro your phone tells you too. Free: save one to your calendar app from its menu.")}</Text>
        <Link href={pro ? "/app/notifications" : "/app/pro"}>{pro ? tr("Notifications") : tr("About Pro")}</Link>
      </VStack>
    </HStack>
  );
}
