"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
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
import { INSTALL_STEPS } from "@/lib/guideContent";
import { browserHere } from "@/lib/installAha";
import { badgeSupported, setBadgeOn, useBadgeOn } from "@/lib/iconBadge";
import { ICON_BADGE } from "@/lib/domain/install";

const noBadgeSub = () => () => {};
import { installPlatform, isStandalone } from "@/lib/installPrompt";
import { useAccount } from "@/lib/cloud/auth";
import { useEntitledSpaces } from "@/lib/pro";
import { fmtTime, atLocal, todayISO, addDays, fmtWeekdayShort, hhmmFromMs } from "@/lib/dates";
import { showToast } from "@/components/ui/toast";
import { isNotifyType, MAX_PER_DAY_OPTIONS, nextSleep, SLEEP_AWARE_FREE, type NotifyType } from "@/lib/domain/notifyCentre";
import { myQuietDays } from "@/lib/notifySleep";
import { getState, useAppState } from "@/lib/store";
import { isUpToDate, useSyncStatus } from "@/lib/cloud/sync";
import { sameQuiet, type QuietDays } from "@/lib/domain/notifyCentre";
import { haptic } from "@/lib/prefs";
import {
  NOTIFY_DEFAULTS, centreReady, countNotify, disablePush, enablePush, loadNotifyPrefs, permission, pushIsOn, recordAsk, remindersReady, saveNotifyPrefs, support,
  type NotifyPrefs,
} from "@/lib/push";
import { DROP_IT_IN } from "@/lib/domain/dropFlag";
import { msg, useI18n } from "@/lib/i18n";

type Toggle = { k: keyof Pick<NotifyPrefs, "plans" | "polls" | "whos_in" | "tasks" | "groceries" | "together" | "reminders">; label: string; description: string; pro?: boolean };

const BASICS: Toggle[] = [
  { k: "plans", label: msg("Plans"), description: msg("An hour before a plan starts. Not if you said you can’t make it.") },
  { k: "polls", label: msg("Polls"), description: msg("A new poll, or one closing before you voted.") },
  { k: "whos_in", label: msg("Who’s in"), description: DROP_IT_IN ? msg("When someone asks you something, or answers you.") : msg("When someone answers a plan you made.") },
];
const SMART: Toggle[] = [
  { k: "reminders", label: msg("Don’t forget"), description: msg("When a long-term reminder comes up, a week before, and on the day."), pro: true },
  { k: "tasks", label: msg("Tasks"), description: msg("When a task is given to you, and what’s due today in your round-up."), pro: true },
  { k: "together", label: msg("Free together"), description: msg("When everyone in a space is free for two hours this week."), pro: true },
  { k: "groceries", label: msg("Shopping list"), description: msg("Once a week, when the shared list is getting long."), pro: true },
];

/** What a one-tap mute from an alert says (WCW-203). */
const MUTED: Record<NotifyType, string> = {
  plans: msg("Plan reminders are off."),
  polls: msg("Poll alerts are off."),
  whos_in: msg("Who’s in alerts are off."),
  tasks: msg("Task alerts are off."),
  groceries: msg("Shopping list nudges are off."),
  together: msg("Free together alerts are off."),
  reminders: msg("Don’t forget alerts are off."),
};
const TYPE_KEYS = new Set<string>(["plans", "polls", "whos_in", "tasks", "groceries", "together", "reminders"]);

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
  const uid = session?.user?.id ?? null;
  const pro = useEntitledSpaces().size > 0;
  const [device, setDevice] = useState<DeviceState>("checking");
  const { tr, trn } = useI18n();
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [opened] = useState(() => ({ today: todayISO(), now: hhmmFromMs(Date.now()), at: Date.now() }));
  // This device's shifts, once synced: the source of Follow my sleep's quiet stretches.
  const state = useAppState();
  const sync = useSyncStatus();
  const synced = !!state && !!session && isUpToDate(sync);
  const live = useMemo<QuietDays | null>(() => (state && synced ? myQuietDays(state, opened.at) : null), [state, synced, opened.at]);
  const liveQuiet = useRef<QuietDays | null>(null);
  useEffect(() => {
    liveQuiet.current = live;
    // Saved stretches out of date (shifts changed since): save the fresh ones, quietly.
    if (live && prefs?.sleep_aware && !sameQuiet(prefs.quiet_days, live)) saveNotifyPrefs({ ...prefs, quiet_days: live }).catch(() => {});
  }, [live, prefs]);

  useEffect(() => {
    deviceState().then(setDevice, () => setDevice("off"));
  }, []);


  const change = (patch: Partial<NotifyPrefs>, base = prefs) => {
    if (!base) return;
    const next = { ...base, ...patch };
    // Follow my sleep saves what this device knows now, never an older copy.
    if (next.sleep_aware && liveQuiet.current) next.quiet_days = liveQuiet.current;
    setPrefs(next);
    haptic("tap");
    // WCW-203: switching a kind off or on is counted per type (numbers only).
    for (const [k, v] of Object.entries(patch)) {
      if (TYPE_KEYS.has(k) && typeof v === "boolean" && base[k as NotifyType] !== v) countNotify([k as NotifyType], v ? "optin" : "optout");
    }
    saveNotifyPrefs(next).then((ok) => setNote(ok ? null : tr("Couldn’t save that. Check your connection and try again.")), () => setNote(tr("Couldn’t save that. Check your connection and try again.")));
  };

  // Follow my sleep (WCW-203): on saves this phone's quiet stretches with it.
  const sleepAllowed = pro || SLEEP_AWARE_FREE;
  const setSleep = (on: boolean) => change(on ? { sleep_aware: true, quiet_days: liveQuiet.current ?? {} } : { sleep_aware: false, quiet_days: {} });
  const today = opened.today;
  const shown = prefs?.sleep_aware ? live ?? prefs.quiet_days : null;
  const next = shown ? nextSleep(shown, today, opened.now) : null;
  const dayName = (iso: string) => (iso === today ? tr("Today") : iso === addDays(today, 1) ? tr("Tomorrow") : fmtWeekdayShort(iso));
  const until = (t: string) => (t === "24:00" ? sample("00:00") : sample(t));

  // WCW-203: "Turn these off" under an alert opens this page with ?mute=type: one tap, with Undo.
  function muteFromAlert(base: NotifyPrefs) {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("mute");
    if (!t) return;
    params.delete("mute");
    const q = params.toString();
    try { window.history.replaceState(window.history.state, "", `${window.location.pathname}${q ? `?${q}` : ""}${window.location.hash}`); } catch {}
    if (!isNotifyType(t) || !base[t]) return;
    change({ [t]: false } as Partial<NotifyPrefs>, base);
    const dismiss = showToast({
      body: tr(MUTED[t]),
      endContent: <Button label={tr("Undo")} variant="ghost" size="md" onClick={() => { change({ [t]: true } as Partial<NotifyPrefs>, { ...base, [t]: false }); dismiss(); }} />,
    });
  }

  useEffect(() => {
    if (!uid) return;
    loadNotifyPrefs().then((p) => {
      const base = p ?? { ...NOTIFY_DEFAULTS };
      setPrefs(base);
      muteFromAlert(base);
    }, () => setPrefs({ ...NOTIFY_DEFAULTS }));
    // Once per account: a refreshed session object must not reload over a change just made.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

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
  const badgeOn = useBadgeOn();
  const badgeHere = useSyncExternalStore(noBadgeSub, () => ICON_BADGE && badgeSupported() && isStandalone(), () => false);

  return (
    <VStack gap={6}>
      <PageHeader back title={tr("Notifications")} />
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
              {INSTALL_STEPS[browserHere()].map((l) => <li key={l}><Text>{tr(l)}</Text></li>)}
              <li><Text>{tr("Open WeCanWhen from your Home Screen and come back here.")}</Text></li>
            </ol>
          )}
          {note && <Text type="supporting" color="secondary" role="alert">{note}</Text>}
          {/* WCW-207: days to the next time together on the app icon (installed app, where the browser can). */}
          {badgeHere && (
            <Switch label={tr("Days to go on the app icon")} description={tr("The icon shows how many days until you’re next together. Nothing on the day itself.")}
              value={badgeOn} onChange={(on) => setBadgeOn(on, getState())} />
          )}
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
                {SMART.filter((t) => t.k !== "reminders" || remindersReady()).map((t) => (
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
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("Alerts that come in quiet hours wait until they end. Tasks, free time and the shopping list arrive together, once a day.")}</Text>
                </VStack>
              </Card>
            ) : (
              <Text color="secondary" textWrap="pretty">
                {tr("Quiet from {from} to {to}: anything that comes in at night waits until morning. With Pro you choose your own quiet hours and a daily round-up time.", { from: sample("22:00"), to: sample("08:00") })}
              </Text>
            )}
            {centreReady() && (
              <Card padding={4}>
                <VStack gap={3}>
                  <HStack gap={2} vAlign="center">
                    <Text weight="semibold">{tr("Shifts and sleep")}</Text>
                    {!sleepAllowed && <Badge variant="info" label="Pro" />}
                  </HStack>
                  <Switch label={tr("Follow my sleep")} description={tr("After a night shift, alerts wait until you’ve slept. Uses the shifts you marked.")}
                    value={sleepAllowed && prefs.sleep_aware} isDisabled={!sleepAllowed} onChange={setSleep}
                    labelPosition="start" labelSpacing="spread" width="100%" />
                  {sleepAllowed && prefs.sleep_aware && (
                    <Text type="supporting" color="secondary" role="status" textWrap="pretty">
                      {next
                        ? tr("Next quiet stretch: {day}, {from} to {to}.", { day: dayName(next.day), from: sample(next.from), to: until(next.to) })
                        : tr("No night shifts in the next two weeks, so the usual quiet hours apply.")}
                    </Text>
                  )}
                  <Selector label={tr("At most")} value={String(prefs.max_per_day)} onChange={(v) => v && change({ max_per_day: Number(v) })}
                    options={MAX_PER_DAY_OPTIONS.map((n) => ({ value: String(n), label: trn(n, "{n} a day", "{n} a day") }))} presentation="adaptive" />
                  <Text type="supporting" color="secondary" textWrap="pretty">{tr("When the day’s alerts are used up, the rest are skipped. Plans stay in the app.")}</Text>
                </VStack>
              </Card>
            )}
          </VStack>
        </>
      )}
    </VStack>
  );
}
