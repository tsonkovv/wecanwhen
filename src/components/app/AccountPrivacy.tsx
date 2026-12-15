"use client";
/**
 * Account data rights on You (WCW-013, decision WCW-D33), shown only when signed in:
 * download a copy of everything in the account, and delete the account.
 * Deleting is refused while you own a shared space someone else uses with an
 * account, so those spaces are listed first with a one-tap hand-over.
 */
import { useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Card } from "@astryxdesign/core/Card";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import { cloudEnabled } from "@/lib/cloud/client";
import { signOut, useAccount } from "@/lib/cloud/auth";
import { deleteAccount, downloadAccountData, handOverSpace, PrivacyError, spacesToHandOver } from "@/lib/cloud/privacy";
import { discardOutbox, syncNow } from "@/lib/cloud/sync";
import { clearErrors } from "@/lib/diagnostics";
import { actions, useAppState } from "@/lib/store";
import { clearAboutYou } from "@/lib/prefs";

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
      clearAboutYou();
      clearErrors();
      await signOut().catch(() => {});
      toast("Your account was deleted");
    });

  const chevron = <Icon icon="chevronRight" color="secondary" />;
  const blocked = handovers.length > 0;
  return (
    <VStack gap={2} as="section" aria-labelledby="privacy-h">
      <h2 id="privacy-h" className="you-group-label">Account data</h2>
      <Card padding={0}>
        <List hasDividers>
          <ListItem
            onClick={doExport}
            isDisabled={!!busy}
            startContent={<Tile hue="purple"><Icon icon={glyph("download")} /></Tile>}
            label={<Text weight="semibold">{busy === "export" ? "Preparing your file…" : "Download account data"}</Text>}
            description="All of it, as one file"
            endContent={chevron}
          />
          {handovers.flatMap((h) =>
            h.candidates.map((m) => (
              <ListItem
                key={`${h.spaceId}-${m.id}`}
                onClick={() => setPending({ kind: "handover", spaceId: h.spaceId, spaceName: h.spaceName, memberId: m.id, memberName: m.name })}
                isDisabled={!!busy}
                startContent={<Tile hue="blue"><Icon icon={glyph("users")} /></Tile>}
                label={<Text weight="semibold">{`Hand over ${h.spaceName} to ${m.name}`}</Text>}
                description="You stay in as an admin"
                endContent={chevron}
              />
            )),
          )}
          <ListItem
            onClick={() => setPending({ kind: "delete" })}
            isDisabled={!!busy || blocked}
            startContent={<span className="tile tile-md you-danger-tile" aria-hidden="true"><Icon icon={glyph("trash")} /></span>}
            label={<span className="you-danger">{busy === "delete" ? "Deleting…" : "Delete my account"}</span>}
            description={blocked ? `Hand over the shared ${handovers.length === 1 ? "space" : "spaces"} you own first` : "For good, on every device"}
          />
        </List>
      </Card>
      <Text type="supporting" color="secondary" textWrap="pretty" className="you-footnote">
        Deleting removes spaces only you use. In shared spaces you stay in past plans and costs as “Former member”, without your name or email, so everyone’s balances stay right.
      </Text>
      {msg && <FieldStatus type="error" variant="detached" message={msg} />}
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
