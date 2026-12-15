"use client";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { AccountPrivacy } from "@/components/app/AccountPrivacy";
import { AccountSection } from "@/components/app/AccountSection";
import { Diagnostics } from "@/components/app/Diagnostics";
import { glyph } from "@/components/ui/glyph";
import { Tile, useUndoToast } from "@/components/ui/kit";
import "@/components/ui/you.css";
import { downloadBackup } from "@/lib/backup";
import { useAccount } from "@/lib/cloud/auth";
import { cloudEnabled } from "@/lib/cloud/client";
import { APP_VERSION, clearErrors } from "@/lib/diagnostics";
import { requestGuide } from "@/lib/guide";
import type { Currency } from "@/lib/domain/money";
import { ActionError, ME, actions, useAppState } from "@/lib/store";
import { clearAboutYou } from "@/lib/prefs";

const noop = () => () => {};
const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const chevron = <Icon icon="chevronRight" color="secondary" />;

/**
 * You (WCW-038): one calm, scannable screen in the shape people already know
 * from phone settings, TimeTree, Cozi and banking apps.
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
  const standalone = useSyncExternalStore(noop, isStandalone, () => false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(s.profile.name);
  const [signingIn, setSigningIn] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const people = [...new Set(s.spaces.flatMap((sp) => sp.members).filter((m) => m.id !== ME).map((m) => m.name))];
  const spaces = s.spaces.length;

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

  return (
    <VStack gap={6}>
      {/* ---------- Identity ---------- */}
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
              <HStack gap={1.5} vAlign="center">
                <Icon icon={glyph(s.cloud ? "cloud" : "lock")} size="sm" color="secondary" />
                <Text color="secondary" type="supporting">{s.cloud ? "Synced with your account" : "Saved on this device"}</Text>
              </HStack>
            </VStack>
            <IconButton label="Edit your name" variant="ghost" icon={<Icon icon={glyph("pencil")} />} onClick={() => { setName(s.profile.name); setEditing(true); }} />
          </HStack>
        )}
        {!editing && spaces > 0 && (
          <Link href="/app/spaces" className="you-stats">
            <span><strong className="tnum">{spaces}</strong> {spaces === 1 ? "space" : "spaces"}</span>
            <span aria-hidden="true">·</span>
            <span className="you-stats-people">{people.length ? `with ${listNames(people)}` : "just you so far"}</span>
          </Link>
        )}
      </Card>

      {/* ---------- Account: an invitation first, the form only when chosen ---------- */}
      {cloudEnabled && ready && !session && !signingIn ? (
        <Card>
          <VStack gap={3}>
            <HStack gap={3} vAlign="center">
              <Tile hue="blue"><Icon icon={glyph("cloud")} /></Tile>
              <VStack gap={0.5}>
                <Text weight="semibold">Use it on all your devices</Text>
                <Text type="supporting" color="secondary" textWrap="pretty">Sign in with your email to sync your spaces. No password needed.</Text>
              </VStack>
            </HStack>
            <Button variant="primary" width="100%" label="Sign in with email" onClick={() => setSigningIn(true)} />
          </VStack>
        </Card>
      ) : (
        <AccountSection />
      )}

      {/* ---------- Pro: one featured card ---------- */}
      <Link href="/app/pro" className="you-pro">
        <Tile hue="purple"><Icon icon={glyph("star")} /></Tile>
        <span className="you-pro-text">
          <strong>WeCanWhen Pro</strong>
          <span>Up to 25 people in one shared space you choose</span>
        </span>
        {chevron}
      </Link>

      {/* ---------- Preferences ---------- */}
      <Group title="Preferences">
        <ListItem href="/app/settings" startContent={<Tile hue="blue"><Icon icon={glyph("sliders")} /></Tile>} label={<Text weight="semibold">Settings</Text>} description="Look, week start, clock, start screen, features" endContent={chevron} />
        <ListItem
          startContent={<Tile hue="green"><Icon icon={glyph("coins")} /></Tile>}
          label={<Text weight="semibold">Currency</Text>}
          description="For new expenses"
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

      {/* ---------- Help ---------- */}
      <Group title="Help">
        {!standalone && (
          <ListItem href="/app/install" startContent={<Tile hue="green"><Icon icon={glyph("download")} /></Tile>} label={<Text weight="semibold">Install on your phone</Text>} description="Home screen, full screen, works offline" endContent={chevron} />
        )}
        <ListItem onClick={() => requestGuide("tour")} startContent={<Tile hue="pink"><Icon icon={glyph("sparkles")} /></Tile>} label={<Text weight="semibold">Take the tour</Text>} description="A 20-second look around" endContent={chevron} />
        <ListItem onClick={() => requestGuide("whatsNew")} startContent={<Tile hue="yellow"><Icon icon={glyph("bolt")} /></Tile>} label={<Text weight="semibold">What’s new</Text>} description={/^\d/.test(APP_VERSION) ? `In version ${APP_VERSION}` : "In this version"} endContent={chevron} />
        <ListItem href="/" startContent={<Tile hue="orange"><Icon icon={glyph("info")} /></Tile>} label={<Text weight="semibold">About WeCanWhen</Text>} endContent={chevron} />
      </Group>

      {/* ---------- Your data ---------- */}
      <Group
        title="Your data"
        footnote={s.cloud
          ? "Your spaces are kept in your account and on this device. Export a copy any time."
          : "Everything stays on this device, in this browser. Nothing is sent anywhere. Export now and then to keep a backup."}
      >
        <ListItem onClick={download} startContent={<Tile hue="purple"><Icon icon={glyph("download")} /></Tile>} label={<Text weight="semibold">Export backup</Text>} description="Save a file with all your spaces" endContent={chevron} />
        <ListItem onClick={() => file.current?.click()} startContent={<Tile hue="blue"><Icon icon={glyph("upload")} /></Tile>} label={<Text weight="semibold">Restore backup</Text>} description="Replace this device’s data with a file" endContent={chevron} />
      </Group>
      <input ref={file} type="file" accept="application/json" hidden onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />

      <AccountPrivacy />

      <Card padding={0}>
        <List>
          <ListItem
            onClick={() => setConfirmWipe(true)}
            startContent={<span className="tile tile-md you-danger-tile" aria-hidden="true"><Icon icon={glyph("trash")} /></span>}
            label={<span className="you-danger">Delete all data on this device</span>}
          />
        </List>
      </Card>

      <Diagnostics />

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
