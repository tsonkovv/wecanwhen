"use client";
/**
 * Inviting one person, from wherever they stand as "Not joined yet" (WCW-257): the invitation as they will see it,
 * and one button that hands it to the phone's share sheet. The link is made while you look at it, so the tap opens
 * the share sheet at once (an iPhone refuses it when something is still loading in between). A browser that can't
 * share copies the link instead.
 */
import { useEffect, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import type { CardSheetProps } from "@/components/app/ShareCards";
import { DoneButton } from "@/components/ui/DoneButton";
import { glyph } from "@/components/ui/glyph";
import { BottomSheet } from "@/components/ui/Sheet";
import { SheetHead } from "@/components/ui/SheetHead";
import { dismissToasts, useToast } from "@/components/ui/toast";
import { createInviteLink, InviteError } from "@/lib/cloud/sync";
import { withInviteNames } from "@/lib/domain/inviteLink";
import { useI18n } from "@/lib/i18n";
import { inviteMessage } from "@/lib/inviteText";
import { noteInviteSent } from "@/lib/invitesSent";
import { haptic } from "@/lib/prefs";
import type { InviteOf } from "@/lib/shareCards";
import { spaceLabel } from "@/lib/spaceName";
import { spaceById, useAppState } from "@/lib/store";
import { SpaceInvitation } from "./SpaceInvitation";

/** Opened again within the hour it is the same link, not one more that works. */
const made = new Map<string, { at: number; link: Promise<string> }>();
function linkFor(account: string, { spaceId, memberId }: InviteOf): Promise<string> {
  const key = `${account}|${spaceId}|${memberId}`;
  const had = made.get(key);
  if (had && Date.now() - had.at < 3_600_000) return had.link;
  const link = createInviteLink(spaceId, memberId);
  made.set(key, { at: Date.now(), link });
  link.catch(() => made.delete(key));
  return link;
}

export function InviteSheet({ of, isOpen, onClose }: CardSheetProps<InviteOf>) {
  const s = useAppState();
  const { tr } = useI18n();
  const sp = s ? spaceById(s, of.spaceId) : undefined;
  const who = sp?.members.find((m) => m.id === of.memberId);
  // They joined, or were taken out, while it was open: there is nothing left to send.
  const isOver = !who || !!who.account || !s?.cloud;
  useEffect(() => { if (isOpen && isOver) onClose(); }, [isOpen, isOver, onClose]);
  useEffect(() => { if (isOpen) dismissToasts(); }, [isOpen]);
  const name = who?.name ?? "";
  return (
    <BottomSheet isOpen={isOpen && !isOver} onOpenChange={(open) => { if (!open) { haptic("soft"); onClose(); } }} label={tr("Invite {name}", { name })} height="hug" padding={4}>
      {isOpen && !isOver && <Invite of={of} account={s.cloud!.userId} who={name} space={sp ? spaceLabel(sp) : ""} by={s.profile.name} onClose={onClose} />}
    </BottomSheet>
  );
}

function Invite({ of, account, who, space, by, onClose }: { of: InviteOf; account: string; who: string; space: string; by: string; onClose: () => void }) {
  const { tr } = useI18n();
  const toast = useToast();
  const { spaceId, memberId } = of;
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wasCopied, setWasCopied] = useState(false);
  // Neither sharing nor copying is allowed here: then the link itself, to press and hold.
  const [inPlain, setInPlain] = useState(false);
  const [canShare, setCanShare] = useState(() => typeof navigator.share === "function");

  useEffect(() => {
    let gone = false;
    linkFor(account, { spaceId, memberId }).then(
      (url) => { if (!gone) setLink(url); },
      (x) => { if (!gone) setErr(x instanceof InviteError ? x.message : tr("Couldn’t create an invite link. Check your connection.")); },
    );
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tr` only words the error
  }, [account, spaceId, memberId, tries]);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(t);
  }, [copied]);

  // Which space, who invites and for whom ride in the fragment only (WCW-102).
  const url = link && withInviteNames(link, { space, by, to: who });
  const send = async () => {
    if (!url || busy) return;
    haptic("tap");
    setBusy(true);
    try {
      await navigator.share({ title: tr("Invitation to “{space}”", { space }), text: inviteMessage({ who, space }), url });
      haptic("success");
      noteInviteSent(memberId);
      toast({ body: tr("Invite sent. You’ll see when {name} joins.", { name: who }) });
      onClose();
    } catch (e) {
      // Changed their mind: it stays open. A browser that refuses to share copies from here on.
      if ((e as DOMException)?.name !== "AbortError") { setCanShare(false); toast({ body: tr("Couldn’t open sharing on this device.") }); }
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!url) return;
    haptic("tap");
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setWasCopied(true);
    } catch {
      setInPlain(true);
      toast({ body: tr("Couldn’t copy. Press and hold the link to copy it.") });
    }
  };
  return (
    <VStack gap={4}>
      <SheetHead title={tr("Invite {name}", { name: who })} onClose={onClose} />
      <SpaceInvitation space={space} by={by} to={who} place="sheet" />
      {err ? (
        <VStack gap={3}>
          <Banner status="error" title={err} />
          <Button variant="primary" size="lg" width="100%" label={tr("Try again")} onClick={() => { setErr(""); setTries((n) => n + 1); }} />
        </VStack>
      ) : (
        <VStack gap={2}>
          {canShare && <Button variant="primary" size="lg" width="100%" label={tr("Send invite")} icon={<Icon icon={glyph("share")} />} isLoading={busy || !url} onClick={() => void send()} />}
          <DoneButton variant={canShare ? "secondary" : "primary"} size="lg" width="100%" label={tr("Copy link")} doneLabel={tr("Copied")} icon={<Icon icon={glyph("link")} />} isDone={copied} isDisabled={!url} onClick={() => void copy()} />
          {inPlain && <TextInput label={tr("Invite link")} value={url} isReadOnly width="100%" />}
        </VStack>
      )}
      <Text type="supporting" color="secondary" textWrap="pretty" role="status">{wasCopied && `${tr("Copied. Paste it in your chat.")} `}{tr("This link is for one person. It works once and expires in 7 days.")}</Text>
    </VStack>
  );
}
