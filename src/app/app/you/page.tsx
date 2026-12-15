"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { InfoTip } from "@astryxdesign/core/InfoTip";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { RowIcon, useAccountPrivacy } from "@/components/app/AccountPrivacy";
import { AccountSection, syncLabel, syncVariant } from "@/components/app/AccountSection";
import { Diagnostics } from "@/components/app/Diagnostics";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import "@/components/ui/you.css";
import { downloadBackup } from "@/lib/backup";
import { signOut, useAccount } from "@/lib/cloud/auth";
import { syncNow, useSyncStatus } from "@/lib/cloud/sync";
import { cloudEnabled } from "@/lib/cloud/client";
import { clearErrors } from "@/lib/diagnostics";
import { requestGuide } from "@/lib/guide";
import type { Currency } from "@/lib/domain/money";
import { ActionError, ME, actions, useAppState } from "@/lib/store";
import { clearAboutYou } from "@/lib/prefs";
import { pushIsOn } from "@/lib/push";

const noop = () => () => {};
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const chevron = <Icon icon="chevronRight" color="secondary" />;

/**
 * You (WCW-038, tidied in T-041): one calm, scannable screen in the shape people
 * already know from phone settings, TimeTree, Cozi and banking apps.
 *  - One top card: who you are, account and sync state, who you plan with. No
 *    second Account card; the sync explanation sits behind a small info tip.
 *  - Sentence-case group labels, quiet row icons; colour only on Pro and danger rows.
 *  - Sign out, hand-over and delete rows share one card at the bottom.
 *  - Identity card on top: who you are, where your data lives, who you plan with.
 *    The name is edited in place (pencil), not in a separate form.
 *  - Sign-in is a single invitation until you choose it; the email form opens on tap.
 *  - Pro is one featured card, not a row among settings.
 *  - Inset grouped lists with small labels; rows show their current value
 *    (currency) so nothing has to be opened to check it.
 *  - Things that no longer apply hide themselves (Install inside the installed app).
 *  - Destructive action sits alone at the bottom, version as a quiet footer.
 */
export default function YouPage() {
  const s = useAppState()!;
  const toast = useUndoToast();
  const { ready, session } = useAccount();
  const sync = useSyncStatus();
  const privacy = useAccountPrivacy();
  const standalone = useSyncExternalStore(noop, isStandalone, () => false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(s.profile.name);
  const [signingIn, setSigningIn] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [alerts, setAlerts] = useState<boolean | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { void pushIsOn().then(setAlerts).catch(() => setAlerts(false)); }, []);

  const people = [...new Set(s.spaces.flatMap((sp) => sp.members).filter((m) => m.id !== ME).map((m) => m.name))];
  const spaces = s.spaces.length;
  const waiting = sync.pending + sync.held;

  const download = () => {
    downloadBackup();
    toast("Backup downloaded");
  };
  const saveName = () => {
    const next = name.trim();
    if (!next) return;
    setEditing(false);
    if (next === s.profile.name) return;
    const before = s.profile.name;
    actions.setName(next);
    toast("Name saved", () => { actions.setName(before); setName(before); });
  };
  const cancelEdit = () => { setName(s.profile.name); setEditing(false); };
  const doSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      setSigningIn(false);
    } catch {
      toast("Couldn’t sign out. Try again.");
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <VStack gap={6}>
      {/* ---------- One top card: identity, account, sync, people ---------- */}
      <Card>
        {editing ? (
          <form noValidate onSubmit={(e) => { e.preventDefault(); saveName(); }}>
            <VStack gap={3}>
              <TextInput label="Your name" value={name} onChange={setName} width="100%" size="lg" autoComplete="given-name" hasAutoFocus enterKeyHint="done" />
              <HStack gap={2}>
                <Button variant="secondary" width="100%" label="Cancel" onClick={cancelEdit} />
                <Button type="submit" variant="primary" width="100%" label="Save" isDisabled={!name.trim()} />
              </HStack>
            </VStack>
          </form>
        ) : (
          <HStack gap={4} vAlign="center">
            <Avatar name={s.profile.name} size={64} tooltip={false} />
            <VStack gap={1} className="you-id">
              <Heading level={1} type="display-3" className="you-name">{s.profile.name}</Heading>
              {session ? (
                <>
                  <Text color="secondary" type="supporting" className="you-email">Signed in as {session.user.email}</Text>
                  <HStack gap={1.5} vAlign="center">
                    <StatusDot variant={syncVariant(sync.phase)} label={sync.phase} isPulsing={sync.phase === "syncing"} />
                    <Text type="supporting" role="status" className="tnum">{syncLabel(sync)}</Text>
                    <InfoTip
                      label="How syncing works"
                      size="sm"
                      content="Your spaces sync to your account, stored in the EU, and to the people in each shared space. Signing out removes them from this device; they stay in your account."
                    />
                  </HStack>
                </>
              ) : (
                <HStack gap={1.5} vAlign="center">
                  <Icon icon={glyph(s.cloud ? "cloud" : "lock")} size="sm" color="secondary" />
                  <Text color="secondary" type="supporting">{s.cloud ? "Synced with your account" : "Saved on this device"}</Text>
                </HStack>
              )}
            </VStack>
            <IconButton label="Edit your name" variant="ghost" icon={<Icon icon={glyph("pencil")} />} onClick={() => { setName(s.profile.name); setEditing(true); }} />
          </HStack>
        )}
        {!editing && session && (sync.phase === "error" || sync.phase === "offline") && (
          <HStack className="you-sync-now"><Button variant="secondary" size="sm" label="Sync now" onClick={() => void syncNow()} /></HStack>
        )}
        {!editing && spaces > 0 && (
          <Link href="/app/spaces" className="you-stats">
            <span><strong className="tnum">{spaces}</strong> {spaces === 1 ? "space" : "spaces"}</span>
            <span aria-hidden="true">·</span>
            <span className="you-stats-people">{people.length ? `with ${listNames(people)}` : "just you so far"}</span>
          </Link>
        )}
        {!editing && cloudEnabled && ready && !session && !signingIn && (
          <div className="you-signin">
            <Text type="supporting" color="secondary" textWrap="pretty">Use it on all your devices. Sign in with your email, no password needed.</Text>
            <Button variant="primary" width="100%" label="Sign in with email" onClick={() => setSigningIn(true)} />
          </div>
        )}
      </Card>

      {/* ---------- Sign-in form, only once chosen ---------- */}
      {cloudEnabled && ready && !session && signingIn && <AccountSection />}

      {/* ---------- Pro: one featured card ---------- */}
      <Link href="/app/pro" className="you-pro">
        <Tile hue="purple"><Icon icon={glyph("star")} /></Tile>
        <span className="you-pro-text">
          <strong>WeCanWhen Pro</strong>
          <span>Up to 8 people in one shared space you choose</span>
        </span>
        {chevron}
      </Link>

      {/* ---------- Preferences ---------- */}
      <Group title="Preferences">
        <ListItem href="/app/settings" startContent={<RowIcon name="sliders" />} label={<Text weight="semibold">Settings</Text>} description="Look and styles, week start, clock, start screen" endContent={chevron} />
        <ListItem
          href="/app/notifications"
          startContent={<RowIcon name="bell" />}
          label={<Text weight="semibold">Notifications</Text>}
          endContent={<HStack gap={2} vAlign="center">{alerts !== null && <Text color="secondary">{alerts ? "On" : "Off"}</Text>}{chevron}</HStack>}
        />
        <ListItem
          startContent={<RowIcon name="coins" />}
          label={<Text weight="semibold">Currency</Text>}
          endContent={
            <Selector
              label="Currency for new expenses"
              isLabelHidden
              variant="ghost"
              size="sm"
              value={s.profile.currency}
              onChange={(v) => v && actions.setCurrency(v as Currency)}
              options={["EUR", "CZK", "GBP", "USD"]}
              presentation="adaptive"
            />
          }
        />
      </Group>

      {/* ---------- Invite and share ---------- */}
      <Group title="Invite and share">
        <ListItem href="/app/spaces" startContent={<RowIcon name="users" />} label={<Text weight="semibold">Invite someone to a space</Text>} endContent={chevron} />
        <ListItem href="/t" startContent={<RowIcon name="share" />} label={<Text weight="semibold">Ask a friend when you’re both free</Text>} description="One link, no app needed" endContent={chevron} />
      </Group>

      {/* ---------- Help ---------- */}
      <Group title="Help">
        {!standalone && (
          <ListItem href="/app/install" startContent={<RowIcon name="download" />} label={<Text weight="semibold">Install on your phone</Text>} endContent={chevron} />
        )}
        <ListItem onClick={() => requestGuide("tour")} startContent={<RowIcon name="sparkles" />} label={<Text weight="semibold">Take the tour</Text>} endContent={chevron} />
        <ListItem onClick={() => requestGuide("whatsNew")} startContent={<RowIcon name="bolt" />} label={<Text weight="semibold">What’s new</Text>} endContent={chevron} />
        <ListItem href="mailto:support@wecanwhen.app" startContent={<RowIcon name="mail" />} label={<Text weight="semibold">Contact us</Text>} description="support@wecanwhen.app" endContent={chevron} />
        <ListItem href="/" startContent={<RowIcon name="info" />} label={<Text weight="semibold">About WeCanWhen</Text>} endContent={chevron} />
      </Group>

      {/* ---------- Your data ---------- */}
      <Group
        title="Your data"
        footnote={s.cloud ? "Kept in your account and on this device." : "Everything stays on this device. Export now and then to keep a backup."}
      >
        <ListItem onClick={download} startContent={<RowIcon name="download" />} label={<Text weight="semibold">Export backup</Text>} endContent={chevron} />
        <ListItem onClick={() => file.current?.click()} startContent={<RowIcon name="upload" />} label={<Text weight="semibold">Restore backup</Text>} endContent={chevron} />
        {privacy?.dataRow}
      </Group>
      <input ref={file} type="file" accept="application/json" hidden onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />

      {/* ---------- Legal ---------- */}
      <Group title="Legal">
        <ListItem href="/privacy" startContent={<RowIcon name="shield" />} label={<Text weight="semibold">Privacy</Text>} endContent={chevron} />
        <ListItem href="/terms" startContent={<RowIcon name="note" />} label={<Text weight="semibold">Terms</Text>} endContent={chevron} />
      </Group>

      {/* ---------- Danger rows, together at the bottom ---------- */}
      <VStack gap={2} as="section" aria-label="Sign out and delete">
        <Card padding={0}>
          <List hasDividers>
            {session && (
              <ListItem
                onClick={() => (waiting > 0 ? setConfirmOut(true) : void doSignOut())}
                isDisabled={signingOut}
                startContent={<RowIcon name="logout" />}
                label={<Text weight="semibold">{signingOut ? "Signing out…" : "Sign out on this device"}</Text>}
              />
            )}
            {privacy?.dangerRows}
            <ListItem
              onClick={() => setConfirmWipe(true)}
              startContent={<span className="tile tile-md you-danger-tile" aria-hidden="true"><Icon icon={glyph("trash")} /></span>}
              label={<span className="you-danger">Delete all data on this device</span>}
            />
          </List>
        </Card>
        {privacy?.extras}
      </VStack>

      <Diagnostics />

      <AlertDialog
        isOpen={confirmOut}
        onOpenChange={setConfirmOut}
        title="Sign out with changes waiting?"
        description={`${waiting} change${waiting === 1 ? "" : "s"} haven’t uploaded yet. They stay on this device until you sign in again.`}
        actionLabel="Sign out anyway"
        actionVariant="destructive"
        onAction={() => { setConfirmOut(false); void doSignOut(); }}
      />
      <AlertDialog
        isOpen={!!restoreFile}
        onOpenChange={(o) => !o && setRestoreFile(null)}
        title="Restore this backup?"
        description="Everything on this device is replaced with the backup."
        actionLabel="Restore"
        actionVariant="primary"
        onAction={async () => {
          const f = restoreFile;
          setRestoreFile(null);
          if (!f) return;
          try {
            actions.importJSON(await f.text());
            toast("Backup restored");
          } catch (x) {
            toast(x instanceof ActionError ? x.message : "That file couldn’t be read.");
          }
        }}
      />
      <AlertDialog
        isOpen={confirmWipe}
        onOpenChange={setConfirmWipe}
        title="Delete all data on this device?"
        description="Spaces, plans, lists, notes and your setup answers on this device are deleted. Export a backup first if you might want it."
        actionLabel="Delete everything"
        onAction={() => { setConfirmWipe(false); actions.resetAll(); clearAboutYou(); clearErrors(); }}
      />
    </VStack>
  );
}

/** Inset grouped list: a small label above, rows in one card, an optional note below. */
function Group({ title, footnote, children }: { title: string; footnote?: string; children: ReactNode }) {
  const id = `g-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <VStack gap={2} as="section" aria-labelledby={id}>
      <h2 id={id} className="you-group-label">{title}</h2>
      <Card padding={0}>
        <List hasDividers>{children}</List>
      </Card>
      {footnote && <Text type="supporting" color="secondary" textWrap="pretty" className="you-footnote">{footnote}</Text>}
    </VStack>
  );
}

function listNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}
