/**
 * Push notification rules (WCW-059, WCW-D66). Pure: no Deno, no network, no
 * database, so vitest covers it (supabase/tests/notify.test.ts) and push-send
 * only moves data around it.
 *
 * Per person, per run (every 5 minutes):
 *  - kinds switched off, or not on their plan, are dropped;
 *  - nothing is sent in quiet hours (things wait; plan reminders expire at the plan);
 *  - urgent kinds go out together as one notification;
 *  - round-up kinds (Pro) wait for the person's round-up time, once a day;
 *  - never more than DAILY_CAP notifications a day, or fewer if the person chose fewer;
 *  - with "follow my sleep" on (WCW-203), the hours after a night shift are quiet too.
 */

export type Kind = "plan_soon" | "poll_new" | "poll_closing" | "whos_in" | "task_assigned" | "task_due" | "groceries" | "together" | "remind" | "ask_new" | "ask_answered";

export interface Item {
  id: number;
  kind: Kind;
  space_name: string;
  subject: string;
  detail: string;
  /** ISO time the item is about (plan start, to-do time), if any. */
  at: string | null;
  url: string;
  due_at: string;
  expires_at: string | null;
}

export interface Prefs {
  plans: boolean;
  polls: boolean;
  whos_in: boolean;
  tasks: boolean;
  groceries: boolean;
  together: boolean;
  /** Long-term reminders (WCW-224). */
  reminders: boolean;
  quiet_from: string; // "22:00" or "22:00:00"
  quiet_to: string;
  digest_at: string;
  tz: string;
  /** At most this many a day (1–5), WCW-203. Free for everyone: fewer is always allowed. */
  max_per_day: number;
  /** Follow my sleep (WCW-203): quiet after night shifts, from quiet_days. */
  sleep_aware: boolean;
  /** Local date → quiet stretches that day ([["08:00","15:00"]]), written by the app from the person's own shifts. */
  quiet_days: Record<string, [string, string][]>;
}

export const DAILY_CAP = 5;
export const DEFAULT_TZ = "Europe/Prague";

/** Free: the three basics (each can be switched off), fixed quiet night, no round-up kinds. */
export const FREE_QUIET = { from: "22:00", to: "08:00" } as const;
/**
 * Follow my sleep for people without Pro (WCW-203). On = free for everyone (WCW-D121, Plamen
 * card 2026-12-20). Off would make it Pro like own quiet hours (WCW-D66). The app reads the same switch.
 */
export const SLEEP_AWARE_FREE = true; // Plamen 2026-12-20 20:15 UTC (card): Follow my sleep for everyone
const DEFAULTS: Prefs = {
  plans: true, polls: true, whos_in: true, tasks: true, groceries: false, together: true, reminders: true,
  quiet_from: FREE_QUIET.from, quiet_to: FREE_QUIET.to, digest_at: "18:00", tz: DEFAULT_TZ,
  max_per_day: DAILY_CAP, sleep_aware: false, quiet_days: {},
};

/** The switch on the Notifications page each kind belongs to: counts, mute and kill rules go by it. */
export type NotifyType = keyof Pick<Prefs, "plans" | "polls" | "whos_in" | "tasks" | "groceries" | "together" | "reminders">;
export const NOTIFY_TYPES: readonly NotifyType[] = ["plans", "polls", "whos_in", "tasks", "groceries", "together", "reminders"];
export const TYPE_OF: Record<Kind, NotifyType> = {
  plan_soon: "plans", poll_new: "polls", poll_closing: "polls", whos_in: "whos_in",
  task_assigned: "tasks", task_due: "tasks", groceries: "groceries", together: "together", remind: "reminders",
  ask_new: "whos_in", ask_answered: "whos_in", // questions with a one-tap answer (WCW-259)
};
export const PRO_KINDS: ReadonlySet<Kind> = new Set(["task_assigned", "task_due", "groceries", "together", "remind"]);
/** Kinds that wait for the daily round-up instead of going out straight away. */
export const ROUNDUP_KINDS: ReadonlySet<Kind> = new Set(["task_due", "groceries", "together"]);

/** Questions and answers (WCW-259): a busy day of them leaves the day's last alert for a plan that begins. */
const ASK_KINDS: ReadonlySet<Kind> = new Set(["ask_new", "ask_answered"]);

/** What actually applies: stored choices, with free limits for people without Pro. */
export function effectivePrefs(stored: Partial<Prefs> | null | undefined, pro: boolean): Prefs {
  const p = { ...DEFAULTS, ...Object.fromEntries(Object.entries(stored ?? {}).filter(([, v]) => v !== null && v !== undefined)) } as Prefs;
  const max = Math.round(Number(p.max_per_day));
  p.max_per_day = Number.isFinite(max) ? Math.min(DAILY_CAP, Math.max(1, max)) : DAILY_CAP;
  if (!p.quiet_days || typeof p.quiet_days !== "object" || Array.isArray(p.quiet_days)) p.quiet_days = {};
  p.sleep_aware = p.sleep_aware === true;
  if (pro) return p;
  return {
    ...p, tasks: false, groceries: false, together: false, reminders: false, quiet_from: FREE_QUIET.from, quiet_to: FREE_QUIET.to, digest_at: DEFAULTS.digest_at,
    sleep_aware: SLEEP_AWARE_FREE && p.sleep_aware,
  };
}

/** Quiet right now after a night shift: today's stretches from the app (WCW-203), only while Follow my sleep is on. */
export function inSleep(prefs: Pick<Prefs, "sleep_aware" | "quiet_days">, date: string, minutes: number): boolean {
  if (!prefs.sleep_aware) return false;
  const day = prefs.quiet_days[date];
  if (!Array.isArray(day)) return false;
  return day.some((w) => Array.isArray(w) && typeof w[0] === "string" && typeof w[1] === "string"
    && minutes >= minutesOf(w[0]) && minutes < (w[1] === "24:00" ? 24 * 60 : minutesOf(w[1])));
}

const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Local date (YYYY-MM-DD) and minutes after midnight in a time zone. */
export function localClock(now: Date, tz: string): { date: string; minutes: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  } catch {
    return localClock(now, DEFAULT_TZ);
  }
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}

/** Quiet hours may wrap midnight (22:00 → 08:00). Equal ends = no quiet hours. */
export function inQuiet(minutes: number, from: string, to: string): boolean {
  const a = minutesOf(from);
  const b = minutesOf(to);
  if (a === b) return false;
  return a < b ? minutes >= a && minutes < b : minutes >= a || minutes < b;
}

export interface Ctx {
  now: Date;
  pro: boolean;
  prefs: Partial<Prefs> | null;
  /** Day the counter belongs to (local date) and how many went out that day. */
  day: string | null;
  sent: number;
  digestOn: string | null;
}

export interface Message {
  /** Which switches this message is about (for one-tap mute and per-type counts). */
  types: NotifyType[];
  title: string;
  body: string;
  url: string;
  tag: string;
  /** Seconds the push service may hold it while the phone is offline. */
  ttl: number;
  urgency: "high" | "normal" | "low";
}

export interface Decision {
  message: Message | null;
  /** Items to close, with why. Items in neither list stay queued for a later run. */
  sent: number[];
  dropped: { id: number; why: "off" | "expired" | "stale" | "capped" }[];
  roundup: boolean;
  localDate: string;
}

const STALE_MS = 24 * 60 * 60 * 1000;

export function decide(items: Item[], ctx: Ctx): Decision {
  const prefs = effectivePrefs(ctx.prefs, ctx.pro);
  const clock = localClock(ctx.now, prefs.tz);
  const now = ctx.now.getTime();
  const dropped: Decision["dropped"] = [];
  const live: Item[] = [];
  for (const it of items) {
    if (!prefs[TYPE_OF[it.kind]] || (PRO_KINDS.has(it.kind) && !ctx.pro)) dropped.push({ id: it.id, why: "off" });
    else if (it.expires_at && Date.parse(it.expires_at) <= now) dropped.push({ id: it.id, why: "expired" });
    else if (!ROUNDUP_KINDS.has(it.kind) && now - Date.parse(it.due_at) > STALE_MS) dropped.push({ id: it.id, why: "stale" });
    else live.push(it);
  }
  const none = { message: null, sent: [], dropped, roundup: false, localDate: clock.date };
  if (!live.length || inQuiet(clock.minutes, prefs.quiet_from, prefs.quiet_to) || inSleep(prefs, clock.date, clock.minutes)) return none;

  const sentToday = ctx.day === clock.date ? ctx.sent : 0;
  const urgent = live.filter((i) => !ROUNDUP_KINDS.has(i.kind));
  const roundupDue = ctx.pro && ctx.digestOn !== clock.date && clock.minutes >= minutesOf(prefs.digest_at);
  const later = roundupDue ? live.filter((i) => ROUNDUP_KINDS.has(i.kind)) : [];
  const out = [...urgent, ...later];
  if (!out.length) return none;
  if (sentToday >= (out.every((i) => ASK_KINDS.has(i.kind)) ? Math.max(1, prefs.max_per_day - 1) : prefs.max_per_day)) {
    // Over the cap: urgent things would be stale tomorrow, so let them go; round-up items wait.
    return { ...none, dropped: [...dropped, ...urgent.map((i) => ({ id: i.id, why: "capped" as const }))] };
  }
  return { message: compose(out, prefs.tz, later.length > 0, clock.date), sent: out.map((i) => i.id), dropped, roundup: later.length > 0, localDate: clock.date };
}

// ---------------------------------------------------------------- words

const time = (iso: string, tz: string) => {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  } catch {
    return "";
  }
};
const dayAndTime = (iso: string, tz: string) => {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)).replace(",", "");
  } catch {
    return "";
  }
};
/** A day in numbers, the hour with it unless it is midnight (whole days): "19.12. 19:00". Reads the same in every language. */
const numbers = (iso: string, tz: string) => {
  const { date } = localClock(new Date(iso), tz), [, m, d] = date.split("-").map(Number), at = time(iso, tz);
  return `${d}.${m}.${at && at !== "00:00" ? ` ${at}` : ""}`;
};
const asked = (it: Item) => (/[?]\s*$/.test(it.subject) ? it.subject : `${it.subject}?`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/**
 * How far off a long-term reminder's date is on the day it is sent, in the same steps as the
 * app's awayText(). "" when there is no date.
 */
const away = (due: string, today: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return "";
  const n = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);
  if (n < 0) return `${plural(-n, "day", "days")} late`;
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n <= 45) return `in ${n} days`;
  const months = Math.round(n / 30.44);
  return months < 23 ? `in ${plural(months, "month", "months")}` : `in ${plural(Math.round(months / 12), "year", "years")}`;
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One line per item, used when several go out together. */
export function line(it: Item, tz: string, today: string): string {
  switch (it.kind) {
    case "plan_soon": return `${it.subject} at ${time(it.at ?? it.due_at, tz)}`;
    case "poll_new": return `New poll: ${it.subject}`;
    case "poll_closing": return `Vote before it closes ${it.detail || "soon"}: ${it.subject}`;
    case "whos_in": return `${it.detail}: ${it.subject}`;
    case "task_assigned": return `New task for you: ${it.subject}`;
    case "task_due": return it.at ? `${it.subject} at ${time(it.at, tz)}` : `${it.subject}, due today`;
    case "groceries": return `${plural(Number(it.detail) || 0, "thing", "things")} on the ${it.space_name} list`;
    case "together": return `Everyone in ${it.space_name} is free ${dayAndTime(it.at ?? it.due_at, tz)}`;
    case "remind": return [it.subject, away(it.detail, today)].filter(Boolean).join(", ");
    case "ask_new": return [it.detail, asked(it), it.at && numbers(it.at, tz)].filter(Boolean).join(" · ");
    case "ask_answered": return `${it.subject} · ${it.detail}`;
  }
}

function single(it: Item, tz: string, today: string): Pick<Message, "title" | "body"> {
  const where = it.space_name ? ` · ${it.space_name}` : "";
  switch (it.kind) {
    case "plan_soon": return { title: it.subject, body: `Starts at ${time(it.at ?? it.due_at, tz)}${where}` };
    case "poll_new": return { title: `New poll in ${it.space_name || "your space"}`, body: `${it.subject} Tap to vote.` };
    case "poll_closing": return { title: `Poll closes ${it.detail || "soon"}`, body: `${it.subject} You haven’t voted yet.` };
    case "whos_in": return { title: it.subject, body: it.detail };
    case "task_assigned": {
      const when = it.at ? dayAndTime(it.at, tz) : capital(away(it.detail, today));
      return { title: "New task for you", body: `${it.subject}${when ? ` · ${when}` : ""}${where}` };
    }
    case "task_due": return { title: "Due today", body: line(it, tz, today) };
    case "groceries": return { title: "Shopping list", body: line(it, tz, today) };
    case "together": return { title: "You’re all free", body: `${it.space_name}: ${dayAndTime(it.at ?? it.due_at, tz)}. Make a plan?` };
    case "remind": return { title: it.subject, body: [capital(away(it.detail, today)), it.space_name].filter(Boolean).join(" · ") };
    // Names, the thing and numbers: no English sentence for a question that asks for a quick answer. `at`: another time.
    case "ask_new": return { title: asked(it), body: [it.detail || it.space_name, it.at && numbers(it.at, tz)].filter(Boolean).join(" · ") };
    case "ask_answered": return { title: it.subject, body: it.detail };
  }
}

export function compose(items: Item[], tz: string, roundup = false, today = localClock(new Date(), tz).date): Message {
  return { ...body(items, tz, roundup, today), types: [...new Set(items.map((i) => TYPE_OF[i.kind]))] };
}

function body(items: Item[], tz: string, roundup: boolean, today: string): Omit<Message, "types"> {
  const urgent = items.some((i) => i.kind === "plan_soon");
  const ttl = urgent ? 30 * 60 : roundup ? 6 * 60 * 60 : 12 * 60 * 60;
  const urgency = urgent ? "high" : "normal";
  // Several answers on one plan read as one update.
  const whos = items.filter((i) => i.kind === "whos_in");
  if (items.length === 1) {
    const it = items[0];
    return { ...single(it, tz, today), url: it.url, tag: `wcw-${it.kind}`, ttl, urgency };
  }
  if (whos.length === items.length && new Set(whos.map((w) => w.subject)).size === 1) {
    return { title: whos[0].subject, body: whos.map((w) => w.detail).join(", "), url: whos[0].url, tag: "wcw-whos_in", ttl, urgency };
  }
  const lines = items.map((i) => line(i, tz, today));
  const shown = lines.slice(0, 4);
  if (lines.length > 4) shown.push(`and ${lines.length - 4} more`);
  const sameUrl = new Set(items.map((i) => i.url)).size === 1;
  return {
    title: roundup ? "Your round-up" : plural(items.length, "update", "updates"),
    body: shown.join("\n"),
    url: sameUrl ? items[0].url : "/app",
    tag: roundup ? "wcw-roundup" : "wcw-updates",
    ttl,
    urgency,
  };
}

/**
 * The link a tap opens, tagged with the types it is about (`wcwn=plans,polls`), so the app
 * can count opens per type and offer one-tap mute (WCW-203). The app strips the tag.
 */
export function openUrl(url: string, types: readonly NotifyType[]): string {
  const known = types.filter((t) => NOTIFY_TYPES.includes(t));
  if (!known.length) return url;
  const [path, hash = ""] = url.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}wcwn=${known.join(",")}${hash ? `#${hash}` : ""}`;
}

/** Only links inside the app are ever put in a notification. */
export function safeUrl(u: string): string {
  return /^\/app(\/|\?|$)/.test(u) && !u.includes("//") ? u : "/app";
}
