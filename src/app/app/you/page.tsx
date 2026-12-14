"use client";
import { useRef, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { AccountPrivacy } from "@/components/app/AccountPrivacy";
import { AccountSection } from "@/components/app/AccountSection";
import { Diagnostics } from "@/components/app/Diagnostics";
import { glyph } from "@/components/ui/glyph";
import { SectionHeader, Tile, useUndoToast } from "@/components/ui/kit";
import { downloadBackup } from "@/lib/backup";
import { APP_VERSION, clearErrors } from "@/lib/diagnostics";
import { requestGuide } from "@/lib/guide";
import type { Currency } from "@/lib/domain/money";
import { ActionError, actions, useAppState } from "@/lib/store";

/**
 * You: settings grouped by how often people need them (frequency of use):
 * profile first, then Settings (look, time, home, features) and app links, data tools last. Risky actions ask
 * once in a dialog; everything else applies immediately.
 */
export default function YouPage() {
  const s = useAppState()!;
  const toast = useUndoToast();
  const [name, setName] = useState(s.profile.name);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const download = () => {
    downloadBackup();
    toast("Backup downloaded");
  };
  const saveName = () => {
    if (!name.trim() || name.trim() === s.profile.name) return;
    const before = s.profile.name;
    actions.setName(name.trim());
    toast("Name saved", () => { actions.setName(before); setName(before); });
  };

  return (
    <VStack gap={6}>
      <HStack gap={4} vAlign="center">
        <Avatar name={s.profile.name} size={72} tooltip={false} />
        <VStack gap={1}>
          <Heading level={1} type="display-3">{s.profile.name}</Heading>
          <Text color="secondary">{s.cloud ? "Synced with your account" : "Saved on this device"}</Text>
        </VStack>
      </HStack>

      <AccountSection />

      <VStack gap={3} as="section">
        <SectionHeader title="Profile" />
        <HStack gap={2} vAlign="end">
          <TextInput label="Your name" value={name} onChange={setName} onEnter={saveName} width="100%" autoComplete="given-name" />
          <span className="no-shrink"><Button variant="secondary" label="Save" isDisabled={!name.trim() || name.trim() === s.profile.name} onClick={saveName} /></span>
        </HStack>
        <Selector
          label="Currency for new expenses"
          value={s.profile.currency}
          onChange={(v) => v && actions.setCurrency(v as Currency)}
          options={["EUR", "CZK", "GBP", "USD"]}
          presentation="adaptive"
        />
      </VStack>

      <VStack gap={3} as="section">
        <SectionHeader title="App" />
        <Card padding={0}>
          <List hasDividers>
            <ListItem href="/app/settings" startContent={<Tile hue="blue"><Icon icon={glyph("sliders")} /></Tile>} label={<Text weight="semibold">Settings</Text>} description="Look, week start, clock, start screen, features you use" endContent={<Icon icon="chevronRight" color="secondary" />} />
            <ListItem href="/app/install" startContent={<Tile hue="green"><Icon icon={glyph("download")} /></Tile>} label={<Text weight="semibold">Install on your phone</Text>} description="Home screen, full screen, works offline" endContent={<Icon icon="chevronRight" color="secondary" />} />
            <ListItem href="/app/pro" startContent={<Tile hue="purple"><Icon icon={glyph("star")} /></Tile>} label={<Text weight="semibold">WeCanWhen Pro</Text>} description="Up to 25 people in one shared space you choose" endContent={<Icon icon="chevronRight" color="secondary" />} />
            <ListItem onClick={() => requestGuide("tour")} startContent={<Tile hue="pink"><Icon icon={glyph("sparkles")} /></Tile>} label={<Text weight="semibold">Take the tour</Text>} description="A 20-second look at where everything lives" endContent={<Icon icon="chevronRight" color="secondary" />} />
            <ListItem onClick={() => requestGuide("whatsNew")} startContent={<Tile hue="yellow"><Icon icon={glyph("bolt")} /></Tile>} label={<Text weight="semibold">What’s new</Text>} description={/^\d/.test(APP_VERSION) ? `Highlights of version ${APP_VERSION}` : "Highlights of this version"} endContent={<Icon icon="chevronRight" color="secondary" />} />
            <ListItem href="/" startContent={<Tile hue="orange"><Icon icon={glyph("info")} /></Tile>} label={<Text weight="semibold">About WeCanWhen</Text>} endContent={<Icon icon="chevronRight" color="secondary" />} />
          </List>
        </Card>
      </VStack>

      <VStack gap={3} as="section">
        <SectionHeader title="Your data" />
        <Text color="secondary" textWrap="pretty">
          {s.cloud
            ? "Your spaces are kept in your account and on this device. Export a copy any time."
            : "Everything is stored only on this device, in this browser. Nothing is sent anywhere. Export now and then if you want a backup."}
        </Text>
        <HStack gap={2}>
          <Button variant="secondary" label="Export backup" width="100%" icon={<Icon icon={glyph("download")} />} onClick={download} />
          <Button variant="secondary" label="Restore backup" width="100%" onClick={() => file.current?.click()} />
        </HStack>
        <input ref={file} type="file" accept="application/json" hidden onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        <HStack><Button variant="destructive" label="Delete all data on this device" onClick={() => setConfirmWipe(true)} /></HStack>
      </VStack>

      <AccountPrivacy />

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
        description="Spaces, plans, lists and notes on this device are deleted. Export a backup first if you might want it."
        actionLabel="Delete everything"
        onAction={() => { setConfirmWipe(false); actions.resetAll(); clearErrors(); }}
      />
    </VStack>
  );
}
