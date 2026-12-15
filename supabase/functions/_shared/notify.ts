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
 *  - never more than DAILY_CAP notifications a day.
 */

export type Kind = "plan_soon" | "poll_new" | "poll_closing" | "whos_in" | "task_assigned" | "task_due" | "groceries" | "together";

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
  quiet_from: string; // "22:00" or "22:00:00"
  quiet_to: string;
  digest_at: string;
  tz: string;
}

export const DAILY_CAP = 5;
export const DEFAULT_TZ = "Europe/Prague";

/** Free: the three basics (each can be switched off), fixed quiet night, no round-up kinds. */
export const FREE_QUIET = { from: "22:00", to: "08:00" } as const;
const DEFAULTS: Prefs = {
  plans: true, polls: true, whos_in: true, tasks: true, groceries: false, together: true,
  quiet_from: FREE_QUIET.from, quiet_to: FREE_QUIET.to, digest_at: "18:00", tz: DEFAULT_TZ,
};

const TYPE_OF: Record<Kind, keyof Pick<Prefs, "plans" | "polls" | "whos_in" | "tasks" | "groceries" | "together">> = {
  plan_soon: "plans", poll_new: "polls", poll_closing: "polls", whos_in: "whos_in",
  task_assigned: "tasks", task_due: "tasks", groceries: "groceries", together: "together",
};
export const PRO_KINDS: ReadonlySet<Kind> = new Set(["task_assigned", "task_due", "groceries", "together"]);
/** Kinds that wait for the daily round-up instead of going out straight away. */
export const ROUNDUP_KINDS: ReadonlySet<Kind> = new Set(["task_due", "groceries", "together"]);

/** What actually applies: stored choices, with free limits for people without Pro. */
export function effectivePrefs(stored: Partial<Prefs> | null | undefined, pro: boolean): Prefs {
  const p = { ...DEFAULTS, ...Object.fromEntries(Object.entries(stored ?? {}).filter(([, v]) => v !== null && v !== undefined)) } as Prefs;
  if (pro) return p;
  return { ...p, tasks: false, groceries: false, together: false, quiet_from: FREE_QUIET.from, quiet_to: FREE_QUIET.to, digest_at: DEFAULTS.digest_at };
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
  if (!live.length || inQuiet(clock.minutes, prefs.quiet_from, prefs.quiet_to)) return none;

  const sentToday = ctx.day === clock.date ? ctx.sent : 0;
  const urgent = live.filter((i) => !ROUNDUP_KINDS.has(i.kind));
  const roundupDue = ctx.pro && ctx.digestOn !== clock.date && clock.minutes >= minutesOf(prefs.digest_at);
  const later = roundupDue ? live.filter((i) => ROUNDUP_KINDS.has(i.kind)) : [];
  const out = [...urgent, ...later];
  if (!out.length) return none;
  if (sentToday >= DAILY_CAP) {
    // Over the cap: urgent things would be stale tomorrow, so let them go; round-up items wait.
    return { ...none, dropped: [...dropped, ...urgent.map((i) => ({ id: i.id, why: "capped" as const }))] };
  }
  return { message: compose(out, prefs.tz, later.length > 0), sent: out.map((i) => i.id), dropped, roundup: later.length > 0, localDate: clock.date };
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
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One line per item, used when several go out together. */
export function line(it: Item, tz: string): string {
  switch (it.kind) {
    case "plan_soon": return `${it.subject} at ${time(it.at ?? it.due_at, tz)}`;
    case "poll_new": return `New poll: ${it.subject}`;
    case "poll_closing": return `Vote before it closes ${it.detail || "soon"}: ${it.subject}`;
    case "whos_in": return `${it.detail}: ${it.subject}`;
    case "task_assigned": return `New to-do for you: ${it.subject}`;
    case "task_due": return it.at ? `${it.subject} at ${time(it.at, tz)}` : `${it.subject}, due today`;
    case "groceries": return `${plural(Number(it.detail) || 0, "thing", "things")} on the ${it.space_name} list`;
    case "together": return `Everyone in ${it.space_name} is free ${dayAndTime(it.at ?? it.due_at, tz)}`;
  }
}

function single(it: Item, tz: string): Pick<Message, "title" | "body"> {
  const where = it.space_name ? ` · ${it.space_name}` : "";
  switch (it.kind) {
    case "plan_soon": return { title: it.subject, body: `Starts at ${time(it.at ?? it.due_at, tz)}${where}` };
    case "poll_new": return { title: `New poll in ${it.space_name || "your space"}`, body: `${it.subject} Tap to vote.` };
    case "poll_closing": return { title: `Poll closes ${it.detail || "soon"}`, body: `${it.subject} You haven’t voted yet.` };
    case "whos_in": return { title: it.subject, body: it.detail };
    case "task_assigned": return { title: "New to-do for you", body: `${it.subject}${it.at ? ` · ${dayAndTime(it.at, tz)}` : ""}${where}` };
    case "task_due": return { title: "Due today", body: line(it, tz) };
    case "groceries": return { title: "Shopping list", body: line(it, tz) };
    case "together": return { title: "You’re all free", body: `${it.space_name}: ${dayAndTime(it.at ?? it.due_at, tz)}. Make a plan?` };
  }
}

export function compose(items: Item[], tz: string, roundup = false): Message {
  const urgent = items.some((i) => i.kind === "plan_soon");
  const ttl = urgent ? 30 * 60 : roundup ? 6 * 60 * 60 : 12 * 60 * 60;
  const urgency = urgent ? "high" : "normal";
  // Several answers on one plan read as one update.
  const whos = items.filter((i) => i.kind === "whos_in");
  if (items.length === 1) {
    const it = items[0];
    return { ...single(it, tz), url: it.url, tag: `wcw-${it.kind}`, ttl, urgency };
  }
  if (whos.length === items.length && new Set(whos.map((w) => w.subject)).size === 1) {
    return { title: whos[0].subject, body: whos.map((w) => w.detail).join(", "), url: whos[0].url, tag: "wcw-whos_in", ttl, urgency };
  }
  const lines = items.map((i) => line(i, tz));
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

/** Only links inside the app are ever put in a notification. */
export function safeUrl(u: string): string {
  return /^\/app(\/|\?|$)/.test(u) && !u.includes("//") ? u : "/app";
}
