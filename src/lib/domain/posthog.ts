/**
 * Product analytics in PostHog EU (tool stack Phase 1a, WCW-193, WCW-D115). OFF until the founder
 * says yes to the privacy text: POSTHOG_ON is the switch, like FUNNEL_COUNT_ON, and the privacy
 * page paragraphs follow it.
 *
 * What it adds over the first-party counter (engineering/FUNNEL-EVENTS.md): seven events tied
 * together per browser, so a funnel can be read as "people", not only "times". It never replaces
 * the counter, it only mirrors seven of its steps.
 *
 * Rules (Plamen's brief 2026-12-20):
 *  - nothing loads and nothing is sent before a person taps "Yes" on the consent card;
 *  - anonymous: no identify, no person profiles, no names, emails, rota, plan text or link codes;
 *  - every property is from a fixed list worked out on the device (allow-list below), the page
 *    address is cut to a path bucket, the #fragment (where Free Together keeps names) never leaves;
 *  - IP: PostHog has no client switch for it; the project setting "Discard client IP data" must be
 *    on (Plamen's step) and every event also asks for no GeoIP lookup;
 *  - error reports and anything else pass through scrubText (emails, phone numbers, long digit
 *    runs, link fragments, query strings, tokens).
 * No framework imports.
 */
import { isTogetherPath } from "./togetherPath";
import { MEAL_COUNT_ON } from "./mealFlag";
import type { SegmentLang, Device, Medium } from "./funnelCount";
import type { Channel } from "./channels";

/**
 * The founder's switch. On since Plamen's legal yes 2026-12-20 13:46 UTC (retention 1 year, IP discard ON,
 * DPA signed). It only takes effect in a build that also carries the project key (posthogLive): no key =
 * no script, no consent card, no network call, privacy page unchanged. Rollback: false + release.
 */
export const POSTHOG_ON: boolean = true;

/** EU cloud only (Frankfurt). Never the US host. */
export const POSTHOG_HOST = "https://eu.i.posthog.com";
export const POSTHOG_UI_HOST = "https://eu.posthog.com";

/** Session replay stays off in Phase 1a; when ever turned on, everything is masked (see posthog.ts). */
export const POSTHOG_REPLAY_ON: boolean = false;

/** The seven Phase 1a events. */
export const PH_EVENTS = ["visitor_landing", "link_created", "partner_answered", "overlap_shown", "plan_created", "signup_started", "checkout_started"] as const;
/**
 * WeCanEat (WCW-212): only while MEAL_COUNT_ON, and like the seven only after a yes. The event says a
 * meal was planned, never which one. offered/enabled (once per device) are what the kill rule reads.
 */
export const MEAL_EVENTS = ["meals_offered", "meals_enabled", "meal_planned", "list_generated", "cooked"] as const;
export type MealEvent = (typeof MEAL_EVENTS)[number];
export type PhEvent = (typeof PH_EVENTS)[number] | MealEvent;

/**
 * Counter step (togetherSteps.ts) → PostHog event. Everything not listed is never sent to PostHog.
 * signup_started is not a counter step: it is the sign-up screen being shown (Onboarding.tsx), because
 * since Simplify (WCW-185) most people reach it from Free Together or pricing, not the landing button.
 */
export const STEP_TO_EVENT: Readonly<Record<string, PhEvent>> = {
  visit: "visitor_landing",
  link_made: "link_created",
  answered: "partner_answered",
  overlap_shown: "overlap_shown",
  plan_made: "plan_created",
  checkout_view: "checkout_started",
};

export const eventOfStep = (step: string): PhEvent | null => (Object.hasOwn(STEP_TO_EVENT, step) ? STEP_TO_EVENT[step] : null);

/** Where on the site an event happened, from the path only. */
export const SURFACES = ["landing", "t", "app", "pricing", "intent_page", "vote", "legal", "other"] as const;
export type Surface = (typeof SURFACES)[number];

const LANDINGS = new Set(["/", "/cs", "/pl", "/uk", "/bg"]);
const INTENT = new Set(["/couples-planner", "/plan-with-friends", "/shared-grocery-list", "/split-trip-costs", "/shifts"]);

export function surfaceOf(pathname: string): Surface {
  const p = (pathname || "/").replace(/\.html$/, "").replace(/\/+$/, "").replace(/^\/(cs|pl|uk|bg)(?=\/(t|vote)$)/, "") || "/";
  if (LANDINGS.has(p)) return "landing";
  if (isTogetherPath(p)) return "t";
  if (p === "/app/pro" || p.startsWith("/app/pro/")) return "pricing";
  if (p === "/app" || p.startsWith("/app/")) return "app";
  if (INTENT.has(p) || /^\/(guides|cs\/navody)(\/|$)/.test(p)) return "intent_page";
  if (p === "/vote") return "vote";
  if (p === "/privacy" || p === "/terms") return "legal";
  return "other";
}

/** Fixed path per surface: the only "page address" PostHog ever sees. */
export const SURFACE_PATH: Readonly<Record<Surface, string>> = {
  landing: "/",
  t: "/t",
  app: "/app",
  pricing: "/app/pro",
  intent_page: "/intent",
  vote: "/vote",
  legal: "/legal",
  other: "/other",
};

export type PhProps = {
  surface: Surface;
  lang: SegmentLang;
  device: Device;
  channel: Channel | "direct";
  medium: Medium;
  campaign: string;
  app_version?: string;
};

/**
 * Properties we allow in an event. PostHog's own $-properties not listed here are dropped in
 * before_send (that removes $referrer, $current_url, $pathname, $host, screen sizes, $raw_user_agent…).
 * $lib/$lib_version/$insert_id/$time/$session_id/$window_id/$device_id/token/distinct_id are what the
 * PostHog server needs to accept and join events.
 */
export const ALLOWED_PROPS = new Set([
  "surface", "lang", "device", "channel", "medium", "campaign", "app_version",
  "token", "distinct_id", "$lib", "$lib_version", "$insert_id", "$time", "$session_id", "$window_id", "$device_id",
  "$current_url", "$pathname", "$process_person_profile", "$geoip_disable", "$ip",
  // error tracking (scrubbed below)
  "$exception_list", "$exception_level", "$exception_fingerprint",
]);

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
const URL_TAIL = /(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi;
const TOKENISH = /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|sk_(?:live|test)_\w+|phc_\w+|[a-f0-9]{32,})\b/gi;

/** Cuts personal data out of free text (error messages, stack frames). */
export function scrubText(s: string): string {
  return s.replace(URL_TAIL, "$1").replace(TOKENISH, "[key]").replace(EMAIL, "[email]").replace(PHONE, "[number]").slice(0, 500);
}

type Exc = { type?: unknown; value?: unknown; mechanism?: unknown; stacktrace?: { frames?: unknown[]; type?: unknown } };

function scrubException(list: unknown): unknown {
  if (!Array.isArray(list)) return undefined;
  return list.slice(0, 5).map((e: Exc) => ({
    type: typeof e?.type === "string" ? scrubText(e.type).slice(0, 80) : "Error",
    value: typeof e?.value === "string" ? scrubText(e.value) : "",
    mechanism: e?.mechanism,
    stacktrace: e?.stacktrace && Array.isArray(e.stacktrace.frames)
      ? {
          type: e.stacktrace.type,
          // file, function, line and column only: no source lines, no variables, no URL query/fragment
          frames: e.stacktrace.frames.slice(-30).map((f) => {
            const x = (f ?? {}) as Record<string, unknown>;
            return {
              filename: typeof x.filename === "string" ? scrubText(x.filename) : undefined,
              function: typeof x.function === "string" ? x.function.slice(0, 80) : undefined,
              lineno: typeof x.lineno === "number" ? x.lineno : undefined,
              colno: typeof x.colno === "number" ? x.colno : undefined,
              in_app: x.in_app,
              platform: x.platform,
            };
          }),
        }
      : undefined,
  }));
}

export type CaptureLike = { event: string; properties?: Record<string, unknown>; $set?: unknown; $set_once?: unknown; [k: string]: unknown };

const ALLOWED_EVENTS = new Set<string>([...PH_EVENTS, ...(MEAL_COUNT_ON ? MEAL_EVENTS : []), "$exception"]);

/**
 * The last word before anything leaves the browser (PostHog before_send). Returns null to drop.
 * Only our seven events and scrubbed errors pass; properties are cut to the allow-list, the URL
 * to its surface path, and person properties are removed.
 */
export function scrubEvent<T extends CaptureLike>(ev: T | null, surface: Surface): T | null {
  if (!ev || !ALLOWED_EVENTS.has(ev.event)) return null;
  const props: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ev.properties ?? {})) {
    if (!ALLOWED_PROPS.has(k)) continue;
    if (typeof v === "string" && k !== "token" && k !== "distinct_id" && !k.startsWith("$")) props[k] = scrubText(v).slice(0, 40);
    else props[k] = v;
  }
  props.$current_url = `https://wecanwhen.app${SURFACE_PATH[surface]}`;
  props.$pathname = SURFACE_PATH[surface];
  props.$process_person_profile = false;
  props.$geoip_disable = true;
  props.$ip = null;
  if (ev.event === "$exception") props.$exception_list = scrubException(props.$exception_list);
  const out = { ...ev, properties: props } as T;
  delete out.$set;
  delete out.$set_once;
  return out;
}

/** Consent: one choice per browser, stored on this device only. */
export const CONSENT_KEY = "wcw-analytics";
export type Consent = "yes" | "no" | null;
export const parseConsent = (raw: string | null): Consent => (raw === "yes" || raw === "no" ? raw : null);

/** The key in the build must look like a PostHog project key; anything else keeps it off. */
export const validKey = (k: string | undefined): k is string => typeof k === "string" && /^phc_[A-Za-z0-9]{8,64}$/.test(k);

/** Analytics (card, events, privacy paragraphs) is live only with the switch (or a preview build) AND a key. */
export const posthogLive = (key: string | undefined, preview: boolean, on: boolean = POSTHOG_ON): boolean => (on || preview) && validKey(key);
