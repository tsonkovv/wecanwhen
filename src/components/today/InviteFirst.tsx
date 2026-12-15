"use client";
/**
 * The first thing Today asks when a shared space has only you in it (WCW-084).
 * With an account it leads to the invite link; on a device-only planner it adds
 * people by name, which is what that build can do. One button, no dismiss: it
 * goes away by itself once someone is in.
 */
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { cloudEnabled } from "@/lib/cloud/client";

export function InviteFirst({ spaceId, spaceName, kind }: { spaceId: string; spaceName: string; kind: string }) {
  const href = `/app/space?id=${encodeURIComponent(spaceId)}&tab=people`;
  return (
    <Card padding={4} elevation="low" data-testid="invite-first">
      <HStack gap={3} vAlign="start">
        <Tile hue={hueFor(kind)}><Icon icon={glyph("users")} /></Tile>
        <VStack gap={2}>
          <VStack gap={0.5}>
            <Text weight="semibold">Bring your people into {spaceName}</Text>
            <Text color="secondary" textWrap="pretty">
              {cloudEnabled
                ? "Free times line up, votes count and costs split once they’re in. Send a link: they join from their own phone."
                : "Free times line up, votes count and costs split once they’re in. Add who it’s for."}
            </Text>
          </VStack>
          <HStack>
            <Button variant="primary" label={cloudEnabled ? "Invite people" : "Add people"} href={href} />
          </HStack>
        </VStack>
      </HStack>
    </Card>
  );
}
