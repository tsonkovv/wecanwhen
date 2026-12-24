"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GuideStep } from "@/lib/domain/guide";
import { shouldAsk, type Moment } from "@/lib/domain/notifyAsk";
import { useAccount } from "@/lib/cloud/auth";
import { cloudEnabled } from "@/lib/cloud/client";
import { isStandalone } from "@/lib/installPrompt";
import { haptic } from "@/lib/prefs";
import { enablePush, loadAskState, noteOpened, onNotifyMoment, permission, recordAsk, refreshPush, support } from "@/lib/push";
import { openTypes, withoutTag } from "@/lib/domain/notifyCentre";
import { syncSleepQuiet } from "@/lib/notifySleep";
import { getState, useAppState } from "@/lib/store";
import { useSyncStatus } from "@/lib/cloud/sync";
import { msg, tr } from "@/lib/i18n";

type SpotlightType = typeof import("./Spotlight").Spotlight;

const TITLE: Record<Moment, string> = {
  plan: msg("Get a nudge an hour before"),
  poll: msg("Know when a poll needs you"),
  answer: msg("Hear back when people answer"),
  task: msg("Know when a to-do is yours"),
  reminder: msg("Get a nudge when it’s time"),
  install: msg("Now it can remind you"),
};
const WHAT = msg("An hour before a plan, when a poll needs your vote, and when someone answers Who’s in. Quiet at night, and only a few a day.");

const WHAT_REMINDER = msg("Your phone tells you when a reminder comes up, a week before its date and on the day. Quiet at night, and only a few alerts a day.");

const asked = (m: Moment, signedIn: boolean): GuideStep[] => [
  { notify: true, title: TITLE[m], body: m === "reminder" ? WHAT_REMINDER : WHAT },
  signedIn
    ? { title: msg("Alerts are on"), body: msg("Choose which ones you get in Settings, under Notifications. You can switch them off there any time.") }
    : { title: msg("Alerts are on"), body: msg("They start once you sign in, so your shared plans can reach this phone. Choose which ones in Settings, under Notifications.") },
];
const installFirst: GuideStep[] = [
  { install: true, title: msg("Alerts need the Home Screen"), body: msg("On iPhone, WeCanWhen can send alerts once it’s on your Home Screen. Add it, open it from there, and you can turn them on.") },
];

let sleepSynced = false;
// One ask per app start at most.
let shownThisVisit = false;
/** Device flag: the first Home Screen launch has had its ask. */
const INSTALL_KEY = "wcw-notify-installed";
const installAskDone = () => { try { return localStorage.getItem(INSTALL_KEY) === "1"; } catch { return true; } };
const markInstallAsk = () => { try { localStorage.setItem(INSTALL_KEY, "1"); } catch {} };

/**
 * Asks for notifications in context (WCW-059): on the first launch from the
 * Home Screen (where iPhones can show alerts at all), and right after a plan, a
 * poll, an answer or a to-do. Never on a cold first visit, never during setup or
 * another guide. Same spotlight card as the tour; the browser's own prompt only
 * opens from the tap on Turn on.
 */
export function NotifyAsk() {
  const { ready, session } = useAccount();
  const signedIn = !!session;
  const [steps, setSteps] = useState<GuideStep[] | null>(null);
  const [Spot, setSpot] = useState<SpotlightType | null>(null);
  const result = useRef<"later" | "yes">("later");
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);

  // Keep this device's subscription fresh on the server (also saves one made before signing in).
  useEffect(() => {
    if (!signedIn) return;
    refreshPush().catch(() => {});
  }, [signedIn]);

  // WCW-203: keep Follow my sleep's quiet stretches in step with this person's shifts, once a
  // visit, after the first sync (before it, this device may not have them yet).
  const state = useAppState();
  const sync = useSyncStatus();
  const synced = signedIn && !!state && sync.phase === "synced" && !!sync.lastSync;
  useEffect(() => {
    if (!synced || sleepSynced) return;
    sleepSynced = true;
    syncSleepQuiet(getState()).catch(() => {});
  }, [synced]);

  // WCW-203: opened from a notification (its link carries wcwn=type,...): count it once, tidy the address.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const types = openTypes(search);
    if (!types.length) return;
    noteOpened(types);
    try { window.history.replaceState(window.history.state, "", withoutTag(pathname, search, hash)); } catch {}
  }, []);

  const tryAsk = useCallback((m: Moment) => {
    if (shownThisVisit) return false;
    const sup = support();
    const ok = shouldAsk({
      state: loadAskState(), now: Date.now(), support: sup, permission: permission(), signedIn,
      busy: !!document.querySelector(".guide"), moment: m, canSync: cloudEnabled,
    });
    if (!ok) return false;
    shownThisVisit = true;
    // Let the toast and any celebration land first.
    setTimeout(() => {
      if (!live.current || document.querySelector(".guide")) { shownThisVisit = false; return; }
      import("./Spotlight").then((mod) => {
        if (!live.current) return;
        result.current = "later";
        setSpot(() => mod.Spotlight);
        setSteps(sup === "needs-install" ? installFirst : asked(m, signedIn));
      }, () => { shownThisVisit = false; });
    }, m === "install" ? 300 : 1100);
    return true;
  }, [signedIn]);

  useEffect(() => onNotifyMoment((m) => { tryAsk(m); }), [tryAsk]);

  // First launch from the Home Screen: once setup and the tour are out of the way.
  useEffect(() => {
    if (!ready || !isStandalone() || installAskDone()) return;
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (tries > 90) return clearInterval(t); // give up after ~3 minutes; the in-context asks remain
      if (!getState().profile.onboarded || document.querySelector(".guide")) return;
      clearInterval(t);
      markInstallAsk();
      tryAsk("install");
    }, 2000);
    return () => clearInterval(t);
  }, [ready, tryAsk]);

  const onNotify = useCallback(async () => {
    const r = await enablePush();
    if (r === "on") { result.current = "yes"; haptic("success"); }
    // A browser "Block" is final; the card should not come back.
    if (r === "denied") recordAsk("never");
    return r === "on";
  }, []);

  const close = useCallback(() => {
    if (permission() !== "denied") recordAsk(result.current);
    setSteps(null);
  }, []);

  if (!steps || !Spot) return null;
  return <Spot steps={steps} label={tr("Notifications")} onClose={close} onNotify={onNotify} />;
}
