"use client";
/**
 * Web Push on this device (WCW-059). Alerts are sent by the server (Supabase
 * Edge Function push-send), so they need an account: the server only knows the
 * plans that are synced. The device keeps no copy of what it was sent.
 *
 * The VAPID public key comes from the server (push_public_key); the private key
 * lives in Supabase Vault and never reaches the app or the repo.
 */
import { cloud } from "./cloud/client";
import { afterAsk, iosVersionOf, keyBytes, parseAskState, pushSupport, type AskState, type Moment, type Support } from "./domain/notifyAsk";
import { installPlatform, isStandalone } from "./installPrompt";
import { actionDue, DAILY_CAP, isNotifyType, type NotifyType, type QuietDays } from "./domain/notifyCentre";
import { FUNNEL_COUNT_ON } from "./domain/funnelCount";

export type { Moment } from "./domain/notifyAsk";

const ASK_KEY = "wcw-notify-ask";
const MOMENT = "wcw:notify-moment";

export function support(): Support {
  if (typeof window === "undefined") return "unsupported";
  const p = installPlatform();
  const ios = p === "ios" || p === "ios-inapp";
  const hasPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  return pushSupport({ hasPush, ios, iosVersion: ios ? iosVersionOf(navigator.userAgent) : null, standalone: isStandalone() });
}

export function permission(): NotificationPermission | "unsupported" {
  return typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported";
}

// ---------------------------------------------------------------- the moment to ask

/** Call right after something worth hearing back about. The prompt decides whether to ask. */
export function notifyMoment(m: Moment) {
  if (typeof window === "undefined") return;
  // WCW-203: a plan, vote, answer or to-do soon after opening an alert counts as acting on it.
  if (m !== "install") noteActed();
  window.dispatchEvent(new CustomEvent(MOMENT, { detail: m }));
}

export function onNotifyMoment(fn: (m: Moment) => void) {
  const h = (e: Event) => fn((e as CustomEvent<Moment>).detail);
  window.addEventListener(MOMENT, h);
  return () => window.removeEventListener(MOMENT, h);
}

export function loadAskState(): AskState | null {
  try {
    return parseAskState(localStorage.getItem(ASK_KEY));
  } catch {
    return null;
  }
}

export function recordAsk(outcome: "later" | "never" | "yes") {
  try {
    localStorage.setItem(ASK_KEY, JSON.stringify(afterAsk(loadAskState(), Date.now(), outcome)));
  } catch {}
}

// ---------------------------------------------------------------- subscribe

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  // In development there is no worker; don't wait forever.
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

async function save(sub: PushSubscription): Promise<boolean> {
  const c = await cloud();
  if (!c) return false;
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) return false;
  const { error } = await c.rpc("push_subscribe", {
    p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth,
    p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone ?? null,
  });
  return !error;
}

export type EnableResult = "on" | "denied" | "dismissed" | "unavailable" | "error";

/** Must be called from a tap: browsers only show their prompt after one. */
export async function enablePush(): Promise<EnableResult> {
  if (support() !== "ok") return "unavailable";
  const c = await cloud();
  if (!c) return "unavailable";
  const answer = await Notification.requestPermission();
  if (answer === "denied") return "denied";
  if (answer !== "granted") return "dismissed";
  try {
    const reg = await registration();
    if (!reg) return "unavailable";
    const { data: key, error } = await c.rpc("push_public_key");
    if (error || typeof key !== "string" || !key) return "unavailable";
    let sub = await reg.pushManager.getSubscription();
    // A subscription made with another key can't be used: replace it.
    if (sub && sub.options.applicationServerKey) {
      const had = new Uint8Array(sub.options.applicationServerKey);
      const want = keyBytes(key);
      if (had.length !== want.length || had.some((b, i) => b !== want[i])) {
        await sub.unsubscribe().catch(() => {});
        sub = null;
      }
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource });
    // Not signed in yet (a fresh Home Screen app): the device is kept and saved by refreshPush() on sign-in.
    const { data } = await c.auth.getSession();
    if (!data.session) return "on";
    return (await save(sub)) ? "on" : "error";
  } catch {
    return "error";
  }
}

export async function disablePush(): Promise<void> {
  const reg = await registration().catch(() => null);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  const c = await cloud();
  await c?.rpc("push_unsubscribe", { p_endpoint: sub.endpoint });
  await sub.unsubscribe().catch(() => {});
}

/** On app start, signed in: keep the server's copy of this device fresh (keys rotate, accounts switch). */
export async function refreshPush(): Promise<boolean> {
  if (support() !== "ok" || permission() !== "granted") return false;
  const reg = await registration().catch(() => null);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  return sub ? save(sub) : false;
}

/** This device currently receives alerts. */
export async function pushIsOn(): Promise<boolean> {
  if (support() !== "ok" || permission() !== "granted") return false;
  const reg = await registration().catch(() => null);
  return !!(await reg?.pushManager.getSubscription().catch(() => null));
}

// ---------------------------------------------------------------- choices

export interface NotifyPrefs {
  plans: boolean;
  polls: boolean;
  whos_in: boolean;
  tasks: boolean;
  groceries: boolean;
  together: boolean;
  /** WCW-224: long-term reminders. */
  reminders: boolean;
  quiet_from: string;
  quiet_to: string;
  digest_at: string;
  /** WCW-203: at most this many a day (1–5). */
  max_per_day: number;
  /** WCW-203: Follow my sleep (quiet after night shifts). */
  sleep_aware: boolean;
  /** WCW-203: quiet stretches per local day, from this person's own shifts. */
  quiet_days: QuietDays;
}

export const NOTIFY_DEFAULTS: NotifyPrefs = {
  plans: true, polls: true, whos_in: true, tasks: true, groceries: false, together: true, reminders: true,
  quiet_from: "22:00", quiet_to: "08:00", digest_at: "18:00",
  max_per_day: DAILY_CAP, sleep_aware: false, quiet_days: {},
};

const hhmm = (t: unknown, d: string) => (typeof t === "string" && /^\d\d:\d\d/.test(t) ? t.slice(0, 5) : d);
const BASE_COLS = "plans, polls, whos_in, tasks, groceries, together, quiet_from, quiet_to, digest_at";
const CENTRE_COLS = "max_per_day, sleep_aware, quiet_days";
type CentreKey = "max_per_day" | "sleep_aware" | "quiet_days";
// Until the WCW-203 migration is on the server, the page still loads and saves the older choices.
let centreOnServer = true;
// The same for the WCW-224 switch (migration 20261224151500_reminders.sql).
let remindersOnServer = true;

export async function loadNotifyPrefs(): Promise<NotifyPrefs | null> {
  const c = await cloud();
  if (!c) return null;
  let res = await c.from("notification_prefs").select(`${BASE_COLS}, ${CENTRE_COLS}, reminders`).maybeSingle();
  remindersOnServer = !res.error;
  if (res.error) res = await c.from("notification_prefs").select(`${BASE_COLS}, ${CENTRE_COLS}`).maybeSingle();
  if (res.error) {
    centreOnServer = false;
    res = await c.from("notification_prefs").select(BASE_COLS).maybeSingle();
  }
  const { data, error } = res as { data: Record<string, unknown> | null; error: unknown };
  if (error) return null;
  if (!data) return { ...NOTIFY_DEFAULTS };
  return {
    ...NOTIFY_DEFAULTS, ...(data as Partial<NotifyPrefs>),
    quiet_from: hhmm(data.quiet_from, NOTIFY_DEFAULTS.quiet_from),
    quiet_to: hhmm(data.quiet_to, NOTIFY_DEFAULTS.quiet_to),
    digest_at: hhmm(data.digest_at, NOTIFY_DEFAULTS.digest_at),
    max_per_day: typeof data.max_per_day === "number" ? data.max_per_day : DAILY_CAP,
    sleep_aware: data.sleep_aware === true,
    quiet_days: data.quiet_days && typeof data.quiet_days === "object" ? (data.quiet_days as QuietDays) : {},
  };
}

/** Whether the server knows the WCW-203 choices yet (the page hides them until it does). */
export const centreReady = () => centreOnServer;
/** The same for the reminders switch (WCW-224). */
export const remindersReady = () => remindersOnServer;

export async function saveNotifyPrefs(p: NotifyPrefs): Promise<boolean> {
  const c = await cloud();
  if (!c) return false;
  const { data: u } = await c.auth.getUser();
  if (!u.user) return false;
  const row: Partial<NotifyPrefs> & Record<string, unknown> = { user_id: u.user.id, ...p, tz: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "Europe/Prague" };
  if (!centreOnServer) for (const k of ["max_per_day", "sleep_aware", "quiet_days"] as CentreKey[]) delete row[k];
  if (!remindersOnServer) delete row.reminders;
  const { error } = await c.from("notification_prefs").upsert(row);
  return !error;
}

// ---------------------------------------------------------------- counts (WCW-203)

const OPENED = "wcw-notify-opened";

/** One per type: opened, acted on, switched off or on. Numbers only; off until FUNNEL_COUNT_ON. */
export function countNotify(types: NotifyType[], what: "open" | "action" | "optout" | "optin"): void {
  if (!FUNNEL_COUNT_ON || !types.length) return;
  cloud()?.then((c) => {
    for (const t of types) c.rpc("count_notify", { p_type: t, p_what: what }).then(() => {}, () => {});
  }, () => {});
}

/** The app was opened from a notification: count it and remember it for a short while (an action may follow). */
export function noteOpened(types: NotifyType[]): void {
  if (!types.length) return;
  countNotify(types, "open");
  try { sessionStorage.setItem(OPENED, JSON.stringify({ types, at: Date.now() })); } catch {}
}

/** Something worth hearing about was done (a plan, vote, answer, to-do): if it followed an alert, count an action once. */
export function noteActed(): void {
  let opened: { types: NotifyType[]; at: number } | null = null;
  try { opened = JSON.parse(sessionStorage.getItem(OPENED) ?? "null"); sessionStorage.removeItem(OPENED); } catch {}
  const types = actionDue(opened && Array.isArray(opened.types) ? { types: opened.types.filter(isNotifyType), at: Number(opened.at) } : null, Date.now());
  countNotify(types, "action");
}
