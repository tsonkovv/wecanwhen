"use client";
import { OFFER } from "@/lib/domain/offer";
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
import { readSetupRecord, setupCardShows, YourSetup } from "@/components/app/YourSetup";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import "@/components/ui/you.css";
import { avatarSrc } from "@/lib/avatars";
import { downloadBackup } from "@/lib/backup";
import { signOut, useAccount } from "@/lib/cloud/auth";
import { syncNow, useSyncStatus } from "@/lib/cloud/sync";
import { cloudEnabled } from "@/lib/cloud/client";
import { clearErrors } from "@/lib/diagnostics";
import { requestGuide } from "@/lib/guide";
import type { Currency } from "@/lib/domain/money";
import { ActionError, ME, actions, useAppState } from "@/lib/store";
import { pressable, pressableText } from "@/lib/press";
import { clearAboutYou } from "@/lib/prefs";
import { forgetTogether } from "@/lib/togetherSent";
import { pushIsOn } from "@/lib/push";
import { useI18n } from "@/lib/i18n";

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
  const { tr, trn } = useI18n();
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

  // Your setup (WCW-116): while its card shows, the rows below don't repeat its steps.
  const [setupRecord] = useState(readSetupRecord);
  const setupFacts = {
    picture: !!s.profile.avatar,
    invited: s.spaces.some((sp) => sp.kind !== "personal" && sp.members.length > 1),
    alerts: cloudEnabled ? alerts : undefined,
    standalone,
  };
  const setupShows = setupCardShows(setupFacts, setupRecord);

  const people = [...new Set(s.spaces.flatMap((sp) => sp.members).filter((m) => m.id !== ME).map((m) => m.name))];
  const spaces = s.spaces.length;
  const waiting = sync.pending + sync.held;

  const download = () => {
    downloadBackup();
    toast(tr("Backup downloaded"));
  };
  const saveName = () => {
    const next = name.trim();
    if (!next) return;
    setEditing(false);
    if (next === s.profile.name) return;
    const before = s.profile.name;
    actions.setName(next);
    toast(tr("Name saved"), () => { actions.setName(before); setName(before); });
  };
  const cancelEdit = () => { setName(s.profile.name); setEditing(false); };
  const doSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
      setSigningIn(false);
    } catch {
      toast(tr("Couldn’t sign out. Try again."));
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
              <TextInput label={tr("Your name")} value={name} onChange={setName} width="100%" size="lg" autoComplete="given-name" hasAutoFocus enterKeyHint="done" />
              <HStack gap={2}>
                <Button variant="secondary" width="100%" label={tr("Cancel")} onClick={cancelEdit} />
                <Button type="submit" variant="primary" width="100%" label={tr("Save")} isDisabled={!name.trim()} />
              </HStack>
            </VStack>
          </form>
        ) : (
          <HStack gap={4} vAlign="center">
            <Avatar name={s.profile.name} src={avatarSrc(s.profile.avatar)} size={64} tooltip={false} />
            <VStack gap={1} className="you-id">
              <Heading level={1} type="display-3" className="you-name">{s.profile.name}</Heading>
              {session ? (
                <>
                  <Text color="secondary" type="supporting" className="you-email">{tr("Signed in as {email}", { email: session.user.email ?? "" })}</Text>
                  <HStack gap={1.5} vAlign="center">
                    <StatusDot variant={syncVariant(sync.phase)} label={sync.phase} isPulsing={sync.phase === "syncing"} />
                    <Text type="supporting" role="status" className="tnum">{syncLabel(sync)}</Text>
                    <InfoTip
                      label={tr("How syncing works")}
                      size="sm"
                      content={tr("Your spaces sync to your account, stored in the EU, and to the people in each shared space. Signing out removes them from this device; they stay in your account.")}
                    />
                  </HStack>
                </>
              ) : (
                <HStack gap={1.5} vAlign="center">
                  <Icon icon={glyph(s.cloud ? "cloud" : "lock")} size="sm" color="secondary" />
                  <Text color="secondary" type="supporting">{s.cloud ? tr("Synced with your account") : tr("Saved on this device")}</Text>
                </HStack>
              )}
            </VStack>
            <IconButton label={tr("Edit your name")} variant="ghost" icon={<Icon icon={glyph("pencil")} />} onClick={() => { setName(s.profile.name); setEditing(true); }} />
          </HStack>
        )}
        {!editing && session && (sync.phase === "error" || sync.phase === "offline") && (
          <HStack className="you-sync-now"><Button variant="secondary" size="sm" label={tr("Sync now")} onClick={() => void syncNow()} /></HStack>
        )}
        {!editing && spaces > 0 && (
          <Link href="/app/spaces" className="you-stats" {...pressableText}>
            <strong className="tnum">{trn(spaces, "{n} space", "{n} spaces")}</strong>
            <span aria-hidden="true">·</span>
            <span className="you-stats-people">{people.length ? tr("with {names}", { names: listNames(people, tr) }) : tr("just you so far")}</span>
          </Link>
        )}
        {!editing && cloudEnabled && ready && !session && !signingIn && (
          <div className="you-signin">
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("Use it on all your devices. Sign in with your email, no password needed.")}</Text>
            <Button variant="primary" width="100%" label={tr("Sign in with email")} onClick={() => setSigningIn(true)} />
          </div>
        )}
      </Card>

      {/* ---------- Sign-in form, only once chosen ---------- */}
      {cloudEnabled && ready && !session && signingIn && <AccountSection />}

      {/* ---------- Your setup: progress with a payoff per step (WCW-116) ---------- */}
      <YourSetup {...setupFacts} />

      {/* ---------- Pro: one featured card ---------- */}
      <Link href="/app/pro" className="you-pro" {...pressable}>
        <Tile hue="purple"><Icon icon={glyph("star")} /></Tile>
        <span className="you-pro-text">
          <strong>WeCanWhen Pro</strong>
          <span>{tr("Up to {n} people in one shared space you choose", { n: OFFER.pro.people })}</span>
        </span>
        {chevron}
      </Link>

      {/* ---------- Preferences ---------- */}
      <Group id="preferences" title={tr("Preferences")}>
        <ListItem href="/app/settings" startContent={<RowIcon name="sliders" />} label={<Text weight="semibold">{tr("Settings")}</Text>} description={<Wrap>{tr("Look and styles, week start, clock, start screen")}</Wrap>} endContent={chevron} />
        <ListItem
          href="/app/notifications"
          startContent={<RowIcon name="bell" />}
          label={<Text weight="semibold">{tr("Notifications")}</Text>}
          endContent={<HStack gap={2} vAlign="center">{alerts !== null && <Text color="secondary">{alerts ? tr("On") : tr("Off")}</Text>}{chevron}</HStack>}
        />
        <ListItem
          startContent={<RowIcon name="coins" />}
          label={<Text weight="semibold">{tr("Currency")}</Text>}
          endContent={
            <Selector
              label={tr("Currency for new expenses")}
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
      <Group id="invite" title={tr("Invite and share")}>
        {!setupShows && <ListItem href="/app/spaces" startContent={<RowIcon name="users" />} label={<Text weight="semibold">{tr("Invite someone to a space")}</Text>} endContent={chevron} />}
        <ListItem href="/t" startContent={<RowIcon name="share" />} label={<Text weight="semibold">{tr("Ask a friend when you’re both free")}</Text>} description={<Wrap>{tr("One link, no app needed")}</Wrap>} endContent={chevron} />
      </Group>

      {/* ---------- Help ---------- */}
      <Group id="help" title={tr("Help")}>
        {!standalone && !setupShows && (
          <ListItem href="/app/install" startContent={<RowIcon name="download" />} label={<Text weight="semibold">{tr("Install on your phone")}</Text>} endContent={chevron} />
        )}
        <ListItem onClick={() => requestGuide("tour")} startContent={<RowIcon name="sparkles" />} label={<Text weight="semibold">{tr("Take the tour")}</Text>} endContent={chevron} />
        <ListItem onClick={() => requestGuide("whatsNew")} startContent={<RowIcon name="bolt" />} label={<Text weight="semibold">{tr("What’s new")}</Text>} endContent={chevron} />
        <ListItem href="mailto:support@wecanwhen.app" startContent={<RowIcon name="mail" />} label={<Text weight="semibold">{tr("Contact us")}</Text>} description={<Wrap>support@wecanwhen.app</Wrap>} endContent={chevron} />
        <ListItem href="/" startContent={<RowIcon name="info" />} label={<Text weight="semibold">{tr("About WeCanWhen")}</Text>} endContent={chevron} />
      </Group>

      {/* ---------- Your data ---------- */}
      <Group
        id="your-data"
        title={tr("Your data")}
        footnote={s.cloud ? tr("Kept in your account and on this device.") : tr("Everything stays on this device. Export now and then to keep a backup.")}
      >
        <ListItem onClick={download} startContent={<RowIcon name="download" />} label={<Text weight="semibold">{tr("Export backup")}</Text>} endContent={chevron} />
        <ListItem onClick={() => file.current?.click()} startContent={<RowIcon name="upload" />} label={<Text weight="semibold">{tr("Restore backup")}</Text>} endContent={chevron} />
        {privacy?.dataRow}
      </Group>
      <input ref={file} type="file" accept="application/json" hidden onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />

      {/* ---------- Legal ---------- */}
      <Group id="legal" title={tr("Legal")}>
        <ListItem href="/privacy" startContent={<RowIcon name="shield" />} label={<Text weight="semibold">{tr("Privacy")}</Text>} endContent={chevron} />
        <ListItem href="/terms" startContent={<RowIcon name="note" />} label={<Text weight="semibold">{tr("Terms")}</Text>} endContent={chevron} />
      </Group>

      {/* ---------- Danger rows, together at the bottom ---------- */}
      <VStack gap={2} as="section" aria-label={tr("Sign out and delete")}>
        <Card padding={0}>
          <List hasDividers>
            {session && (
              <ListItem
                onClick={() => (waiting > 0 ? setConfirmOut(true) : void doSignOut())}
                isDisabled={signingOut}
                startContent={<RowIcon name="logout" />}
                label={<Text weight="semibold">{signingOut ? tr("Signing out…") : tr("Sign out on this device")}</Text>}
              />
            )}
            {privacy?.dangerRows}
            <ListItem
              onClick={() => setConfirmWipe(true)}
              startContent={<span className="tile tile-md you-danger-tile" aria-hidden="true"><Icon icon={glyph("trash")} /></span>}
              label={<span className="you-danger">{tr("Delete all data on this device")}</span>}
            />
          </List>
        </Card>
        {privacy?.extras}
      </VStack>

      <Diagnostics />

      <AlertDialog
        isOpen={confirmOut}
        onOpenChange={setConfirmOut}
        title={tr("Sign out with changes waiting?")}
        description={trn(waiting, "{n} change hasn’t uploaded yet. It stays on this device until you sign in again.", "{n} changes haven’t uploaded yet. They stay on this device until you sign in again.")}
        actionLabel={tr("Sign out anyway")}
        actionVariant="destructive"
        onAction={() => { setConfirmOut(false); void doSignOut(); }}
      />
      <AlertDialog
        isOpen={!!restoreFile}
        onOpenChange={(o) => !o && setRestoreFile(null)}
        title={tr("Restore this backup?")}
        description={tr("Everything on this device is replaced with the backup.")}
        actionLabel={tr("Restore")}
        actionVariant="primary"
        onAction={async () => {
          const f = restoreFile;
          setRestoreFile(null);
          if (!f) return;
          try {
            actions.importJSON(await f.text());
            toast(tr("Backup restored"));
          } catch (x) {
            toast(x instanceof ActionError ? x.message : tr("That file couldn’t be read."));
          }
        }}
      />
      <AlertDialog
        isOpen={confirmWipe}
        onOpenChange={setConfirmWipe}
        title={tr("Delete all data on this device?")}
        description={tr("Spaces, plans, lists, notes and your setup answers on this device are deleted. Export a backup first if you might want it.")}
        actionLabel={tr("Delete everything")}
        onAction={() => { setConfirmWipe(false); actions.resetAll(); clearAboutYou(); forgetTogether(); clearErrors(); }}
      />
    </VStack>
  );
}

/** A row description that wraps instead of truncating with "…" (long languages, 320 px). */
function Wrap({ children }: { children: ReactNode }) {
  return <Text type="supporting" color="secondary" textWrap="pretty">{children}</Text>;
}

/** Inset grouped list: a small label above, rows in one card, an optional note below. */
function Group({ id: key, title, footnote, children }: { id: string; title: string; footnote?: string; children: ReactNode }) {
  // A fixed id: the title is translated, and Cyrillic would not survive a \W slug.
  const id = `g-${key}`;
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

function listNames(names: string[], tr: ReturnType<typeof useI18n>["tr"]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return tr("{a} and {b}", { a: names[0], b: names[1] });
  return tr("{a}, {b} and {count} more", { a: names[0], b: names[1], count: names.length - 2 });
}
