"use client";
/**
 * PostHog EU, consent first (tool stack Phase 1a, WCW-193). See src/lib/domain/posthog.ts for the
 * rules. In short: until a person taps "Yes" on the consent card, the PostHog script is not even
 * downloaded and nothing is sent; events of this page wait in memory and are dropped on "No".
 * Failures are ignored, so no feature ever depends on analytics.
 */
import { APP_VERSION } from "./diagnostics";
import { segmentNow } from "./funnelCount";
import {
  CONSENT_KEY, eventOfStep, parseConsent, POSTHOG_HOST, POSTHOG_REPLAY_ON, POSTHOG_UI_HOST, posthogLive, scrubEvent, surfaceOf,
  type CaptureLike, type Consent, type PhEvent, type PhProps,
} from "./domain/posthog";

type PostHogLike = {
  capture: (event: string, props?: Record<string, unknown>) => unknown;
  opt_out_capturing: () => void;
  opt_in_capturing: () => void;
  reset: () => void;
};

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
/** Preview builds (e2e, Plamen's walkthrough) can turn it on without the founder's switch. */
const PREVIEW = process.env.NEXT_PUBLIC_POSTHOG_PREVIEW === "1";

export const analyticsEnabled = (): boolean => posthogLive(KEY, PREVIEW);

// ---------- consent (this device only) ----------
const listeners = new Set<() => void>();
let consent: Consent | undefined;

export function analyticsConsent(): Consent {
  if (consent !== undefined) return consent;
  try {
    consent = parseConsent(window.localStorage.getItem(CONSENT_KEY));
  } catch {
    consent = null;
  }
  return consent;
}

export function subscribeConsent(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * A screen can hold the question back while someone is in the middle of something (the partner's
 * 10-second answer on /t, "Keep it" on screen under the result): the card waits, the events of
 * this page wait with it, and so do the tips of the app (WCW-243, components/app/Tips.tsx).
 */
let held = 0;
export const consentHeld = (): boolean => held > 0;
export function holdConsent(): () => void {
  held++;
  listeners.forEach((fn) => fn());
  return () => {
    held--;
    listeners.forEach((fn) => fn());
  };
}

export function setAnalyticsConsent(choice: "yes" | "no"): void {
  consent = choice;
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch {}
  listeners.forEach((fn) => fn());
  if (choice === "yes") {
    void load().then((ph) => ph?.opt_in_capturing());
    flush();
  } else {
    queue.length = 0;
    if (client) {
      client.opt_out_capturing();
      client.reset();
    }
    forgetPostHogStorage();
  }
}

/** "No" after "Yes": remove PostHog's own id and settings from this browser. */
function forgetPostHogStorage(): void {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith("ph_") || k.startsWith("__ph")) window.localStorage.removeItem(k);
    for (const k of Object.keys(window.sessionStorage)) if (k.startsWith("ph_") || k.startsWith("__ph")) window.sessionStorage.removeItem(k);
  } catch {}
}

// ---------- loading ----------
let client: PostHogLike | null = null;
let loading: Promise<PostHogLike | null> | null = null;

function load(): Promise<PostHogLike | null> {
  if (!analyticsEnabled() || typeof window === "undefined") return Promise.resolve(null);
  if (loading) return loading;
  loading = (async () => {
    try {
      const [{ default: posthog }] = await Promise.all([
        import("posthog-js"),
        // Bundled with the app, so nothing is fetched from PostHog's script host (CSP stays script-src 'self').
        import("posthog-js/dist/exception-autocapture"),
        POSTHOG_REPLAY_ON ? import("posthog-js/dist/recorder") : Promise.resolve(null),
      ]);
      posthog.init(KEY as string, {
        api_host: POSTHOG_HOST,
        ui_host: POSTHOG_UI_HOST,
        persistence: "localStorage",
        person_profiles: "never",
        respect_dnt: true,
        // Bots are dropped on the live site; preview builds (e2e in a headless browser) keep them.
        opt_out_useragent_filter: PREVIEW,
        // Only the seven events we send by hand: no automatic clicks, page views, heatmaps or performance.
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_heatmaps: false,
        capture_performance: false,
        // Nothing about where people came from or the full address (Free Together keeps names in the #fragment).
        save_referrer: false,
        save_campaign_params: false,
        disable_capture_url_hashes: true,
        mask_personal_data_properties: true,
        property_denylist: ["$referrer", "$referring_domain", "$initial_referrer", "$initial_referring_domain", "$current_url", "$pathname", "$host", "$search_engine"],
        // Replay off in Phase 1a; if ever on, every text, input, attribute and picture is masked.
        disable_session_recording: !POSTHOG_REPLAY_ON,
        mask_all_text: true,
        mask_all_element_attributes: true,
        session_recording: {
          maskAllInputs: true,
          maskTextSelector: "*",
          maskAllElementAttributes: true,
          blockSelector: "img, video, canvas, picture, svg image, [data-ph-block]",
          recordHeaders: false,
          recordBody: false,
          captureCanvas: { recordCanvas: false },
        },
        // Errors: uncaught errors and rejections only, scrubbed in before_send. Never console errors.
        capture_exceptions: { capture_unhandled_errors: true, capture_unhandled_rejections: true, capture_console_errors: false },
        // No surveys, flags, experiments, chat or remote scripts.
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_web_experiments: true,
        advanced_disable_flags: true,
        advanced_disable_feature_flags: true,
        disable_external_dependency_loading: true,
        // Seven small events: send each at once, so none waits in a batch when the page changes.
        request_batching: false,
        before_send: (ev) => {
          if (!ev) return null;
          if (ev.event === "$snapshot") return POSTHOG_REPLAY_ON ? ev : null;
          return scrubEvent(ev as unknown as CaptureLike, surfaceOf(window.location.pathname)) as unknown as typeof ev;
        },
      });
      client = posthog as unknown as PostHogLike;
      return client;
    } catch {
      loading = null;
      return null;
    }
  })();
  return loading;
}

// ---------- events ----------
type Queued = { event: PhEvent; props: PhProps };
const queue: Queued[] = [];

function propsNow(): PhProps {
  const s = segmentNow();
  return { surface: surfaceOf(window.location.pathname), lang: s.lang, device: s.device, channel: s.channel, medium: s.medium, campaign: s.campaign, app_version: APP_VERSION };
}

function send(q: Queued): void {
  void load().then((ph) => {
    try {
      ph?.capture(q.event, q.props);
    } catch {}
  });
}

function flush(): void {
  const all = queue.splice(0, queue.length);
  all.forEach(send);
}

/** Sends one of the seven events, or keeps it for this page until the person chooses. */
const once = new Set<PhEvent>();
const REPEATS = new Set<PhEvent>(["plan_created", "meal_planned", "list_generated", "cooked"]);

export function trackEvent(event: PhEvent): void {
  if (typeof window === "undefined" || !analyticsEnabled()) return;
  const c = analyticsConsent();
  if (c === "no") return;
  // Once per page load, except things made: every new plan, meal and list counts.
  if (!REPEATS.has(event)) {
    if (once.has(event)) return;
    once.add(event);
  }
  const q = { event, props: propsNow() };
  if (c === "yes") send(q);
  else if (queue.length < 20) queue.push(q);
}

/** Mirrors a first-party counter step (togetherCount.ts) when it is one of the seven. */
export function trackStep(step: string): void {
  const e = eventOfStep(step);
  if (e) trackEvent(e);
}

/** Starts PostHog on a page load for someone who already said yes (so errors are caught from the start). */
export function startAnalytics(): void {
  if (analyticsEnabled() && analyticsConsent() === "yes") void load();
}
