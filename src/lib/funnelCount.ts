"use client";
/**
 * Segmented funnel counter (WCW-186). For the seven key steps, sends one more number to
 * count_funnel_segment with the language, device class, channel, medium bucket and campaign tag,
 * all worked out here on the device (src/lib/domain/funnelCount.ts). Sends nothing until
 * FUNNEL_COUNT_ON. The tags of the link a visit arrived with are kept for this tab only
 * (sessionStorage), like the channel (src/lib/channelCount.ts); nothing outlives the tab.
 * Failures are ignored so no feature ever depends on it.
 */
import { wantedLang } from "./i18n";
import { parseCloudConfig } from "./cloud/config";
import { channelOrDirect, deviceOf, followsReader, FUNNEL_COUNT_ON, isSegmentStep, langOf, MEDIUMS, segmentRequest, type Medium, type Segment } from "./domain/funnelCount";

const config = parseCloudConfig(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const TAGS_KEY = "wcw-tags";
const VISIT_KEY = "wcw-visit";

type Tags = { channel: string | null; medium: Medium; campaign: string };

/** Called on the first page of a visit, before the tags are removed from the address bar. */
export function rememberTags(tags: Tags): void {
  try {
    window.sessionStorage.setItem(TAGS_KEY, JSON.stringify(tags));
  } catch {}
}

function recalledTags(): Tags {
  try {
    const t = JSON.parse(window.sessionStorage.getItem(TAGS_KEY) ?? "null");
    if (t && typeof t === "object") {
      return {
        channel: typeof t.channel === "string" ? t.channel : null,
        medium: (MEDIUMS as readonly string[]).includes(t.medium) ? t.medium : "none",
        campaign: typeof t.campaign === "string" ? t.campaign : "none",
      };
    }
  } catch {}
  return { channel: null, medium: "none", campaign: "none" };
}

/** True once per browser tab: the first page of a visit. */
export function firstPageOfVisit(): boolean {
  try {
    if (window.sessionStorage.getItem(VISIT_KEY)) return false;
    window.sessionStorage.setItem(VISIT_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export function segmentNow(): Segment {
  const t = recalledTags();
  const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  return {
    // The free-time link and the app follow the reader's phone, and count before their words have arrived
    // (html still says "en" then); the website's own pages say their language in the html (WCW-239).
    lang: langOf(followsReader(window.location.pathname) ? wantedLang() : document.documentElement.lang),
    device: deviceOf(Math.min(window.screen?.width ?? 1024, window.screen?.height ?? 1024), coarse),
    channel: channelOrDirect(t.channel),
    medium: t.medium,
    campaign: /^[a-z0-9][a-z0-9_-]{0,31}$/.test(t.campaign) ? t.campaign : "none",
  };
}

const sent = new Set<string>();

export function countSegment(step: string): void {
  if (!FUNNEL_COUNT_ON || !config || typeof window === "undefined" || !isSegmentStep(step) || sent.has(step)) return;
  sent.add(step);
  try {
    const { url, init } = segmentRequest(config, step, segmentNow());
    fetch(url, init).catch(() => {});
  } catch {}
}
