"use client";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { glyph } from "@/components/ui/glyph";
import { tr } from "@/lib/i18n";
import { haptic } from "@/lib/prefs";
import { openVote } from "@/lib/shareCards";
import { spaceById, type Poll, type State } from "@/lib/store";

/** "Invite to vote" on an open poll (WCW-153): opens its card and vote link (./VoteSheet.tsx). */
export function InvitePoll({ s, poll, variant = "secondary" }: { s: State; poll: Poll; variant?: "primary" | "secondary" }) {
  const space = spaceById(s, poll.spaceId);
  if (!space || space.kind === "personal") return null;
  return <Button variant={variant} label={tr("Invite to vote")} icon={<Icon icon={glyph("share")} />} onClick={() => { haptic("tap"); openVote(poll.id); }} />;
}
