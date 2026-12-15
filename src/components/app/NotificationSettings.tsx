"use client";
import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Selector } from "@astryxdesign/core/Selector";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { glyph } from "@/components/ui/glyph";
import "./guide.css";
import { DoneButton, holdDone } from "@/components/ui/DoneButton";
import { PageHeader, SectionHeader, Tile } from "@/components/ui/kit";
import { INSTALL_HOW } from "@/lib/guideContent";
import { installPlatform } from "@/lib/installPrompt";
import { useAccount } from "@/lib/cloud/auth";
import { useEntitledSpaces } from "@/lib/pro";
import { fmtTime, atLocal, todayISO } from "@/lib/dates";
import { haptic } from "@/lib/prefs";
import {
  NOTIFY_DEFAULTS, disablePush, enablePush, loadNotifyPrefs, permission, pushIsOn, recordAsk, saveNotifyPrefs, support,
  type NotifyPrefs,
} from "@/lib/push";
import { msg, useI18n } from "@/lib/i18n";

type Toggle = { k: keyof Pick<NotifyPrefs, "plans" | "polls" | "whos_in" | "tasks" | "groceries" | "together">; label: string; description: string; pro?: boolean };

const BASICS: Toggle[] = [
  { k: "plans", label: msg("Plans"), description: msg("An hour before a plan starts. Not if you said you can’t make it.") },
  { k: "polls", label: msg("Polls"), description: msg("A new poll, or one closing before you voted.") },
  { k: "whos_in", label: msg("Who’s in"), description: msg("When someone answers a plan you made.") },
];
const SMART: Toggle[] = [
  { k: "tasks", label: msg("To-dos"), description: msg("When a to-do is given to you, and what’s due today in your round-up."), pro: true },
  { k: "together", label: msg("Free together"), description: msg("When everyone in a space is free for two hours this week."), pro: true },
  { k: "groceries", label: msg("Shopping list"), description: msg("Once a week, when the shared list is getting long."), pro: true },
];

const HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

type DeviceState = "checking" | "on" | "off" | "blocked" | "needs-install" | "unsupported";

async function deviceState(): Promise<DeviceState> {
  const s = support();
  if (s !== "ok") return s;
  if (permission() === "denied") return "blocked";
  return (await pushIsOn()) ? "on" : "off";
}

/**
 * Notifications (WCW-059, WCW-D66). Which alerts you get, and when it's quiet.
 * Choices belong to the account (they're used by the server, on every device);
 * "on or off" belongs to this phone. Plans, polls and Who's in are free; to-dos,
 * free-together, the shopping nudge, your own quiet hours and round-up time come
 * with Pro. Switching everything off is always free.
 */
export function NotificationSettings() {
  const { ready, session } = useAccount();
  const pro = useEntitledSpaces().size > 0;
  const [device, setDevice] = useState<DeviceState>("checking");
  const { tr } = useI18n();
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    deviceState().then(setDevice, () => setDevice("off"));
  }, []);

  useEffect(() => {
    if (session) loadNotifyPrefs().then((p) => setPrefs(p ?? { ...NOTIFY_DEFAULTS }), () => setPrefs({ ...NOTIFY_DEFAULTS }));
  }, [session]);

  const change = (patch: Partial<NotifyPrefs>) => {
    if (!prefs) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    haptic("tap");
    saveNotifyPrefs(next).then((ok) => setNote(ok ? null : tr("Couldn’t save that. Check your connection and try again.")), () => setNote(tr("Couldn’t save that. Check your connection and try again.")));
  };

  const [onDone, setOnDone] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    const r = await enablePush();
    setBusy(false);
    // The button says so first ("Alerts on" with a drawn check, T-060), then turns into "Turn off".
    if (r === "on") { recordAsk("yes"); setOnDone(true); await holdDone(); setOnDone(false); setDevice("on"); setNote(null); }
    else if (r === "denied") { setDevice("blocked"); }
    else if (r === "dismissed") setNote(null);
    else setNote(tr("Alerts couldn’t be turned on here. Try again in a moment."));
  };
  const turnOff = async () => {
    setBusy(true);
    await disablePush().catch(() => {});
    setBusy(false);
    setDevice("off");
  };

  const sample = (t: string) => fmtTime(atLocal(todayISO(), t));
  const signedOut = ready && !session;
  const platform = typeof window === "undefined" ? "desktop" : installPlatform();

  return (
    <VStack gap={6}>
      <PageHeader eyebrow={tr("You")} title={tr("Notifications")} />
      <Text color="secondary" textWrap="pretty">{tr("A few useful alerts about your shared plans, nothing else. Never at night, and never more than five a day.")}</Text>

      {/* ---------- This phone ---------- */}
      <Card padding={4}>
        <VStack gap={3}>
          <HStack gap={3} vAlign="center">
            <Tile hue="purple"><Icon icon={glyph("bell")} /></Tile>
            <VStack gap={0.5}>
              <Text weight="semibold">{platform === "desktop" ? tr("On this device") : tr("On this phone")}</Text>
              <Text type="supporting" color="secondary" role="status">
                {signedOut ? tr("Sign in to get alerts. They come from your synced plans.")
                  : device === "on" ? tr("Alerts are on.")
                  : device === "blocked" ? tr("Blocked in your browser settings.")
                  : device === "needs-install" ? tr("On iPhone, alerts work from the Home Screen app.")
                  : device === "unsupported" ? tr("This browser can’t show alerts.")
                  : device === "checking" ? tr("Checking…")
                  : tr("Alerts are off.")}
              </Text>
            </VStack>
          </HStack>
          {!signedOut && device === "off" && <DoneButton variant="primary" width="100%" label={tr("Turn on alerts")} doneLabel={tr("Alerts on")} isDone={onDone} onClick={turnOn} isLoading={busy} />}
          {!signedOut && device === "on" && <Button variant="secondary" width="100%" label={tr("Turn off on this device")} onClick={turnOff} isLoading={busy} />}
          {device === "blocked" && (
            <Text type="supporting" color="secondary" textWrap="pretty">{tr("To allow them again, open your browser’s site settings for wecanwhen.app and set Notifications to Allow.")}</Text>
          )}
          {device === "needs-install" && (
            <ol className="guide-how" aria-label={tr("How to add it")}>
              {INSTALL_HOW[platform].map((l) => <li key={l}><Text>{tr(l)}</Text></li>)}
              <li><Text>{tr("Open WeCanWhen from your Home Screen and come back here.")}</Text></li>
            </ol>
          )}
          {note && <Text type="supporting" color="secondary" role="alert">{note}</Text>}
        </VStack>
      </Card>

      {session && prefs && (
        <>
          {/* ---------- What you hear about ---------- */}
          <VStack gap={3} as="section" aria-labelledby="what-h">
            <SectionHeader id="what-h" title={tr("What you hear about")} />
            <Card padding={4}>
              <VStack gap={3}>
                {BASICS.map((t) => (
                  <Switch key={t.k} label={tr(t.label)} description={tr(t.description)} value={prefs[t.k]} onChange={(on) => change({ [t.k]: on })}
                    labelPosition="start" labelSpacing="spread" width="100%" />
                ))}
              </VStack>
            </Card>
            <Card padding={4}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center">
                  <Text weight="semibold">{tr("Smart reminders")}</Text>
                  {!pro && <Badge variant="info" label="Pro" />}
                </HStack>
                {SMART.map((t) => (
                  <Switch key={t.k} label={tr(t.label)} description={tr(t.description)} value={pro && prefs[t.k]} isDisabled={!pro} onChange={(on) => change({ [t.k]: on })}
                    labelPosition="start" labelSpacing="spread" width="100%" />
                ))}
                {!pro && <Button variant="secondary" width="100%" label={tr("See what Pro adds")} href="/app/pro" />}
              </VStack>
            </Card>
          </VStack>

          {/* ---------- When ---------- */}
          <VStack gap={3} as="section" aria-labelledby="when-h">
            <SectionHeader id="when-h" title={tr("When")} />
            {pro ? (
              <Card padding={4}>
                <VStack gap={3}>
                  <HStack gap={2} wrap="wrap">
                    <Selector label={tr("Quiet from")} value={prefs.quiet_from} onChange={(v) => v && change({ quiet_from: v })}
                      options={HOURS.map((h) => ({ value: h, label: sample(h) }))} presentation="adaptive" />
                    <Selector label={tr("Until")} value={prefs.quiet_to} onChange={(v) => v && change({ quiet_to: v })}
                      options={HOURS.map((h) => ({ value: h, label: sample(h) }))} presentation="adaptive" />
                  </HStack>
                  <Selector label={tr("Daily round-up")} value={prefs.digest_at} onChange={(v) => v && change({ digest_at: v })}
                    options={HOURS.map((h) => ({ value: h, label: sample(h) }))} presentation="adaptive" />
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Alerts that come in quiet hours wait until they end. To-dos, free time and the shopping list arrive together, once a day.")}</Text>
                </VStack>
              </Card>
            ) : (
              <Text color="secondary" textWrap="pretty">
                {tr("Quiet from {from} to {to}: anything that comes in at night waits until morning. With Pro you choose your own quiet hours and a daily round-up time.", { from: sample("22:00"), to: sample("08:00") })}
              </Text>
            )}
          </VStack>
        </>
      )}
    </VStack>
  );
}
