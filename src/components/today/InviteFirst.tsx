"use client";
/**
 * The first thing Today asks when nobody else is in a shared space yet (WCW-084).
 * It leads to the invite link, and to the sign-in it needs; a build without accounts
 * adds people by name, which is what it can do. With one name in the space it says so by
 * name: they haven't joined yet, and what stands here is on this phone only (WCW-252).
 * Signed in, Invite opens that person's invitation right here (WCW-257).
 * It goes away by itself once someone is in (joined from their own phone, WCW-242), and the
 * X in the corner closes it for that space (WCW-090): the card folds away, the toast
 * offers Undo and says where inviting lives.
 * Closed spaces are kept in device prefs (inviteHidden).
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { hueFor } from "@/components/ui/spaceHue";
import { cloudEnabled } from "@/lib/cloud/client";
import { withHidden, withoutHidden } from "@/lib/inviteFirst";
import { useInvitesSent } from "@/lib/invitesSent";
import { getPrefs, haptic, setPrefs } from "@/lib/prefs";
import { openInvite } from "@/lib/shareCards";
import { tr } from "@/lib/i18n";
import "./invite-first.css";

/** Longest the fold may take before the card is dropped anyway (reduced motion skips transitionend). */
const FOLD_MS = 460;
/** Set by Undo so the card comes back with a small arrival instead of popping in. */
let restored: string | null = null;

export function InviteFirst({ spaceId, spaceName, kind, waiting, isSignedIn }: { spaceId: string; spaceName: string; kind: string; /** names in the space that nobody has joined for */ waiting: { id: string; name: string }[]; isSignedIn: boolean }) {
  const one = cloudEnabled && waiting.length === 1 ? waiting[0] : null;
  const name = one?.name;
  const sent = useInvitesSent(), isSent = !!one && isSignedIn && !!sent[one.id];
  const href = `/app/space?id=${encodeURIComponent(spaceId)}&tab=people`;
  const undoToast = useUndoToast();
  const [leaving, setLeaving] = useState(false);
  const [back] = useState(() => restored === spaceId);
  const done = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { if (restored === spaceId) restored = null; }, [spaceId]);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    setPrefs({ inviteHidden: withHidden(getPrefs().inviteHidden, spaceId) });
    undoToast(tr("Hidden. Invite people any time from Spaces."), () => {
      restored = spaceId;
      setPrefs({ inviteHidden: withoutHidden(getPrefs().inviteHidden, spaceId) });
    });
  };

  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(finish, FOLD_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  const close = () => {
    if (leaving) return;
    haptic("soft");
    // Fold the page gap under the card too, so the cards below land without a last hop.
    const el = box.current;
    const gap = el?.parentElement ? getComputedStyle(el.parentElement).rowGap : "";
    if (el && gap.endsWith("px")) el.style.setProperty("--invite-gap", gap);
    setLeaving(true);
  };

  return (
    <div
      ref={box}
      className="invite-first"
      data-state={leaving ? "leaving" : back ? "back" : undefined}
      onTransitionEnd={(e) => { if (leaving && e.target === e.currentTarget && e.propertyName === "grid-template-rows") finish(); }}
    >
      <div className="invite-first-clip">
        <Card padding={4} elevation="low" data-testid="invite-first">
          <HStack gap={3} vAlign="start">
            <Tile hue={hueFor(kind)}><Icon icon={glyph("users")} /></Tile>
            <StackItem size="fill">
              <VStack gap={2}>
                {/* The words run on under the X: beside it for their whole height, the button ended up behind the tab bar at 320 px (WCW-252). */}
                <div className="invite-first-words">
                <span className="invite-first-x">
                  <IconButton
                    size="md"
                    variant="ghost"
                    label={tr("Hide this card")}
                    icon={<Icon icon={glyph("x")} />}
                    onClick={close}
                    data-testid="invite-first-hide"
                  />
                </span>
                  <Text weight="semibold" display="block">{name ? tr("{name} hasn’t joined yet", { name }) : tr("Bring your people into {space}", { space: spaceName })}</Text>
                  <Text color="secondary" textWrap="pretty" display="block">
                    {name
                      ? isSignedIn ? tr("Only you see this so far. {name} sees it once they join.", { name }) : tr("This is only on your phone so far. {name} sees it once they join. You sign in with your email first.", { name })
                      : cloudEnabled
                      ? tr("Free times line up, votes count and costs split once they’re in. Send a link: they join from their own phone.")
                      : tr("Free times line up, votes count and costs split once they’re in. Add who it’s for.")}
                  </Text>
                </div>
                <HStack>
                  <Button variant={isSent ? "secondary" : "primary"} label={isSent ? tr("Send again") : name ? tr("Invite") : cloudEnabled ? tr("Invite people") : tr("Add people")} {...(one && isSignedIn ? { onClick: () => { haptic("tap"); openInvite(spaceId, one.id); } } : { href })} />
                </HStack>
              </VStack>
            </StackItem>
          </HStack>
        </Card>
      </div>
    </div>
  );
}
