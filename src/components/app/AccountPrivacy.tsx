"use client";
/**
 * Account data rights on You (WCW-013, decision WCW-D33), shown only when signed in:
 * download a copy of everything in the account, and delete the account.
 * Returns rows, not a card (T-041): the download row sits in "Your data" and the
 * hand-over and delete rows in the bottom card with the other danger rows.
 * Deleting is refused while you own a shared space someone else uses with an
 * account, so those spaces are listed first with a one-tap hand-over.
 */
import { useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { FieldStatus } from "@astryxdesign/core/FieldStatus";
import { Icon } from "@astryxdesign/core/Icon";
import { ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { glyph } from "@/components/ui/glyph";
import { useUndoToast } from "@/components/ui/kit";
import { cloudEnabled } from "@/lib/cloud/client";
import { signOut, useAccount } from "@/lib/cloud/auth";
import { deleteAccount, downloadAccountData, handOverSpace, PrivacyError, spacesToHandOver } from "@/lib/cloud/privacy";
import { discardOutbox, syncNow } from "@/lib/cloud/sync";
import { clearErrors } from "@/lib/diagnostics";
import { actions, useAppState } from "@/lib/store";
import { clearAboutYou } from "@/lib/prefs";
import { forgetTogether } from "@/lib/togetherSent";
import { useI18n } from "@/lib/i18n";

type Pending = { kind: "handover"; spaceId: string; spaceName: string; memberId: string; memberName: string } | { kind: "delete" };

export function useAccountPrivacy() {
  const { session } = useAccount();
  const s = useAppState();
  const toast = useUndoToast();
  const { tr, trn } = useI18n();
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
      setMsg(e instanceof PrivacyError ? e.message : tr("Something went wrong. Try again in a moment."));
    } finally {
      setBusy(null);
    }
  };

  const doExport = () => run("export", async () => { await downloadAccountData(); toast(tr("Account data downloaded")); });
  const doHandover = (p: Extract<Pending, { kind: "handover" }>) =>
    run(`handover-${p.spaceId}`, async () => {
      await handOverSpace(p.spaceId, p.memberId);
      await syncNow();
      toast(tr("{name} now owns {space}", { name: p.memberName, space: p.spaceName }));
    });
  const doDelete = () =>
    run("delete", async () => {
      await deleteAccount();
      // The account is gone: drop waiting uploads and this device's copy, then end the session.
      discardOutbox();
      actions.resetAll();
      clearAboutYou();
      forgetTogether();
      clearErrors();
      await signOut().catch(() => {});
      toast(tr("Your account was deleted"));
    });

  const chevron = <Icon icon="chevronRight" color="secondary" />;
  const blocked = handovers.length > 0;
  const dataRow = (
    <ListItem
      onClick={doExport}
      isDisabled={!!busy}
      startContent={<RowIcon name="download" />}
      label={<Text weight="semibold">{busy === "export" ? tr("Preparing your file…") : tr("Download account data")}</Text>}
      endContent={chevron}
    />
  );
  const dangerRows = (
    <>
      {handovers.flatMap((h) =>
        h.candidates.map((m) => (
          <ListItem
            key={`${h.spaceId}-${m.id}`}
            onClick={() => setPending({ kind: "handover", spaceId: h.spaceId, spaceName: h.spaceName, memberId: m.id, memberName: m.name })}
            isDisabled={!!busy}
            startContent={<RowIcon name="users" />}
            label={<Text weight="semibold">{tr("Hand over {space} to {name}", { space: h.spaceName, name: m.name })}</Text>}
            description={<Text type="supporting" color="secondary" textWrap="pretty">{tr("You stay in as an admin")}</Text>}
            endContent={chevron}
          />
        )),
      )}
      <ListItem
        onClick={() => setPending({ kind: "delete" })}
        isDisabled={!!busy || blocked}
        startContent={<span className="tile tile-md you-danger-tile" aria-hidden="true"><Icon icon={glyph("trash")} /></span>}
        label={<span className="you-danger">{busy === "delete" ? tr("Deleting…") : tr("Delete my account")}</span>}
        description={<Text type="supporting" color="secondary" textWrap="pretty">{blocked ? trn(handovers.length, "Hand over the shared space you own first", "Hand over the shared spaces you own first") : tr("For good, on every device")}</Text>}
      />
    </>
  );
  const extras = (
    <>
      {msg && <FieldStatus type="error" variant="detached" message={msg} />}
      <AlertDialog
        isOpen={pending?.kind === "handover"}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.kind === "handover" ? tr("Make {name} the owner of {space}?", { name: pending.memberName, space: pending.spaceName }) : ""}
        description={tr("They can then rename, archive or delete the space and manage who’s in it. You stay in the space as an admin.")}
        actionLabel={tr("Hand over")}
        actionVariant="primary"
        onAction={() => { const p = pending; setPending(null); if (p?.kind === "handover") void doHandover(p); }}
      />
      <AlertDialog
        isOpen={pending?.kind === "delete"}
        onOpenChange={(o) => !o && setPending(null)}
        title={tr("Delete your account for good?")}
        description={tr("{account} and everything only you use are deleted now, and this device is cleared. Download your data first if you might want it. In shared spaces you stay in past plans and costs as “Former member”, without your name or email, so everyone’s balances stay right.", { account: session.user.email ?? tr("Your account") })}
        actionLabel={tr("Delete account")}
        actionVariant="destructive"
        onAction={() => { setPending(null); void doDelete(); }}
      />
    </>
  );
  return { dataRow, dangerRows, extras };
}

/** A quiet row icon: no coloured tile, so only Pro and the danger rows stand out (T-041). */
export function RowIcon({ name }: { name: Parameters<typeof glyph>[0] }) {
  return <span className="you-row-icon" aria-hidden="true"><Icon icon={glyph(name)} /></span>;
}
