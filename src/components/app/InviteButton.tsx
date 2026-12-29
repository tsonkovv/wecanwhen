"use client";
/**
 * The way to invite somebody nobody has joined as yet (WCW-257), beside their name in the list of people and in Who's
 * in on a plan. It opens their invitation; once that went out from this phone it says it can be sent again.
 */
import { Button } from "@astryxdesign/core/Button";
import { tr } from "@/lib/i18n";
import { useInvitesSent } from "@/lib/invitesSent";
import { haptic } from "@/lib/prefs";
import { openInvite } from "@/lib/shareCards";

export function InviteButton({ spaceId, person, isMain = false, href }: { spaceId: string; person: { id: string; name: string }; /** the one thing to do on this screen, until it is done */ isMain?: boolean; /** where to sign in for it first */ href?: string }) {
  const isSent = !!useInvitesSent()[person.id];
  return (
    <Button
      variant={isMain && !isSent ? "primary" : "secondary"}
      size="md"
      label={isSent ? tr("Send again to {name}", { name: person.name }) : tr("Invite {name}", { name: person.name })}
      {...(href ? { href } : { onClick: () => { haptic("tap"); openInvite(spaceId, person.id); } })}
    >
      {isSent ? tr("Send again") : tr("Invite")}
    </Button>
  );
}
