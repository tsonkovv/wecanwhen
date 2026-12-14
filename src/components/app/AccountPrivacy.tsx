"use client";
/**
 * Account data rights on You (WCW-013, decision WCW-D33), shown only when signed in:
 * download a copy of everything in the account, and delete the account.
 * Deleting is refused while you own a shared space someone else uses with an
 * account, so those spaces are listed first with a one-tap hand-over.
 */
import { useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, useUndoToast } from "@/components/ui/kit";
import { cloudEnabled } from "@/lib/cloud/client";
import { signOut, useAccount } from "@/lib/cloud/auth";
import { deleteAccount, downloadAccountData, handOverSpace, PrivacyError, spacesToHandOver } from "@/lib/cloud/privacy";
import { discardOutbox, syncNow } from "@/lib/cloud/sync";
import { clearErrors } from "@/lib/diagnostics";
import { actions, useAppState } from "@/lib/store";

type Pending = { kind: "handover"; spaceId: string; spaceName: string; memberId: string; memberName: string } | { kind: "delete" };

export function AccountPrivacy() {
  const { session } = useAccount();
  const s = useAppState();
  const toast = useUndoToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);

  if (!cloudEnabled || !session || !s) return null;
  const handovers = spacesToHandOver(s);

  const run = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof PrivacyError ? e.message : "Something went wrong. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  };

  const doExport = () => run("export", async () => { await downloadAccountData(); toast("Account data downloaded"); });
  const doHandover = (p: Extract<Pending, { kind: "handover" }>) =>
    run(`handover-${p.spaceId}`, async () => {
      await handOverSpace(p.spaceId, p.memberId);
      await syncNow();
      toast(`${p.memberName} now owns ${p.spaceName}`);
    });
  const doDelete = () =>
    run("delete", async () => {
      await deleteAccount();
      // The account is gone: drop waiting uploads and this device's copy, then end the session.
      discardOutbox();
      actions.resetAll();
      clearErrors();
      await signOut().catch(() => {});
      toast("Your account was deleted");
    });

  return (
    <VStack gap={3} as="section" aria-labelledby="privacy-h">
      <SectionHeader id="privacy-h" title="Account data" />
      <Card>
        <VStack gap={4}>
          <VStack gap={2}>
            <Text weight="semibold">Download your account data</Text>
            <Text color="secondary" type="supporting" textWrap="pretty">
              Everything stored in your account, including shared spaces you’re in, as one JSON file. Invite links are never included.
            </Text>
            <HStack>
              <Button variant="secondary" label="Download account data" icon={<Icon icon={glyph("download")} />} isLoading={busy === "export"} isDisabled={!!busy && busy !== "export"} onClick={doExport} />
            </HStack>
          </VStack>

          <VStack gap={2}>
            <Text weight="semibold">Delete your account</Text>
            <Text color="secondary" type="supporting" textWrap="pretty">
              Spaces only you use are deleted. In spaces you share, you stay in past plans and costs as “Former member”, without your name or email, so everyone’s balances stay right. This can’t be undone.
            </Text>
            {handovers.length > 0 && (
              <VStack gap={2} data-testid="handover-list">
                <Text type="supporting" textWrap="pretty">
                  First hand over the shared {handovers.length === 1 ? "space" : "spaces"} you own. You stay in as an admin.
                </Text>
                {handovers.map((h) => (
                  <HStack key={h.spaceId} gap={2} vAlign="center" wrap="wrap">
                    <Text weight="semibold">{h.spaceName}</Text>
                    {h.candidates.map((m) => (
                      <Button
                        key={m.id}
                        variant="secondary"
                        size="sm"
                        label={`Hand over to ${m.name}`}
                        isLoading={busy === `handover-${h.spaceId}`}
                        isDisabled={!!busy}
                        onClick={() => setPending({ kind: "handover", spaceId: h.spaceId, spaceName: h.spaceName, memberId: m.id, memberName: m.name })}
                      />
                    ))}
                  </HStack>
                ))}
              </VStack>
            )}
            <HStack>
              <Button variant="destructive" label="Delete my account" isLoading={busy === "delete"} isDisabled={!!busy || handovers.length > 0} onClick={() => setPending({ kind: "delete" })} />
            </HStack>
          </VStack>
          {msg && <div role="alert"><FieldStatus type="error" variant="detached" message={msg} /></div>}
        </VStack>
      </Card>
      <AlertDialog
        isOpen={pending?.kind === "handover"}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.kind === "handover" ? `Make ${pending.memberName} the owner of ${pending.spaceName}?` : ""}
        description="They can then rename, archive or delete the space and manage who’s in it. You stay in the space as an admin."
        actionLabel="Hand over"
        actionVariant="primary"
        onAction={() => { const p = pending; setPending(null); if (p?.kind === "handover") void doHandover(p); }}
      />
      <AlertDialog
        isOpen={pending?.kind === "delete"}
        onOpenChange={(o) => !o && setPending(null)}
        title="Delete your account for good?"
        description={`${session.user.email ?? "Your account"} and everything only you use are deleted now, and this device is cleared. Download your data first if you might want it.`}
        actionLabel="Delete account"
        actionVariant="destructive"
        onAction={() => { setPending(null); void doDelete(); }}
      />
    </VStack>
  );
}
