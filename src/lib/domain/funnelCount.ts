/**
 * Full-funnel counting (WCW-186, WCW-D110, Muse queue item 4). Two things, both aggregate and
 * cookieless like the Free Together counter (WCW-D49):
 *  - five more counter steps (visit, plan_made, sunday_shown, sunday_planned, rota_saved), and
 *  - for seven key steps, one more daily number split by language, device class, channel, UTM
 *    medium bucket and campaign tag (public.funnel_segments, 20261220110000_full_funnel.sql).
 * Every value is from a fixed list worked out on the device; nothing about the person, their
 * device, the page they came from, or what they plan is ever sent.
 *
 * FUNNEL_COUNT_ON is the founder's switch: it changes what the privacy page says (the paragraph
 * follows this switch). On since Plamen's yes on 2026-12-20 (WCW-D110); set it to false and
 * release to stop all new counting at once.
 * No framework imports.
 */
import { CHANNELS, type Channel } from "./channels";
import { isTogetherPath } from "./togetherPath";

export const FUNNEL_COUNT_ON: boolean = true; // Plamen 2026-12-20 11:04 UTC (card): yes, with the privacy paragraph

/** Steps that also get the segmented number. Keep in step with the table's check list. */
export const SEGMENT_STEPS = ["visit", "link_made", "link_opened", "answered", "signup_done", "pricing_view", "checkout_view"] as const;
export type SegmentStep = (typeof SEGMENT_STEPS)[number];
export const isSegmentStep = (s: unknown): s is SegmentStep => typeof s === "string" && (SEGMENT_STEPS as readonly string[]).includes(s);

export const SEGMENT_LANGS = ["en", "cs", "pl", "uk", "bg"] as const;
export type SegmentLang = (typeof SEGMENT_LANGS)[number];
export const DEVICES = ["phone", "tablet", "desktop"] as const;
export type Device = (typeof DEVICES)[number];
export const MEDIUMS = ["none", "paid", "social", "email", "referral", "other"] as const;
export type Medium = (typeof MEDIUMS)[number];

export type Segment = { lang: SegmentLang; device: Device; channel: Channel | "direct"; medium: Medium; campaign: string };

/** "cs-CZ" → "cs"; anything we don't ship → "en". */
export function langOf(tag: string | null | undefined): SegmentLang {
  const base = (tag ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return (SEGMENT_LANGS as readonly string[]).includes(base) ? (base as SegmentLang) : "en";
}

/** Pages shown in the reader's own language whatever the address says: /t and /cs/t, /vote, the app. */
export const followsReader = (pathname: string): boolean => /^\/(?:(?:cs|pl|uk|bg)\/)?(?:t|vote|app)(?:\/|$)/.test(pathname);

/**
 * Device class from the shortest screen side and whether the main pointer is a finger. Only the
 * class leaves the device, never the size or the browser.
 */
export function deviceOf(shortSide: number, coarse: boolean): Device {
  if (!coarse) return "desktop";
  return shortSide < 600 ? "phone" : "tablet";
}

const PAID = new Set(["cpc", "ppc", "paid", "paidsocial", "paid_social", "paid-social", "ads", "ad", "display", "cpm", "sponsored"]);
const SOCIAL = new Set(["social", "organic_social", "organic-social", "post", "reel", "reels", "story", "bio", "profile", "video"]);
const EMAIL = new Set(["email", "e-mail", "newsletter", "mail"]);
const REFERRAL = new Set(["referral", "partner", "affiliate", "share", "link"]);

/** utm_medium in buckets: the raw value never leaves the device. */
export function mediumOf(utmMedium: string | null | undefined): Medium {
  const m = (utmMedium ?? "").trim().toLowerCase();
  if (!m) return "none";
  if (PAID.has(m)) return "paid";
  if (SOCIAL.has(m)) return "social";
  if (EMAIL.has(m)) return "email";
  if (REFERRAL.has(m)) return "referral";
  return "other";
}

/**
 * utm_campaign as a short tag we put in our own links ("founding300", "ph-launch"). Anything that
 * doesn't look like one of our tags (spaces, capitals after lowering, @, digits-only ids longer than
 * 32 characters) is dropped to "other", so a forwarded link can't smuggle text into the count.
 */
export function campaignOf(utmCampaign: string | null | undefined): string {
  const c = (utmCampaign ?? "").trim().toLowerCase();
  if (!c) return "none";
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(c) ? c : "other";
}

/** The medium and campaign of a landing URL's query string (before the tags are stripped). */
export function tagsOf(search: string): { medium: Medium; campaign: string } {
  const q = new URLSearchParams(search);
  return { medium: mediumOf(q.get("utm_medium")), campaign: campaignOf(q.get("utm_campaign")) };
}

export const channelOrDirect = (ch: string | null | undefined): Channel | "direct" =>
  ch && (CHANNELS as readonly string[]).includes(ch) ? (ch as Channel) : "direct";

/** The one request the segment counter sends. Pure, so it can be tested without a network. */
export function segmentRequest(cfg: { url: string; key: string }, step: SegmentStep, seg: Segment): { url: string; init: RequestInit } {
  if (!isSegmentStep(step)) throw new Error("unknown step");
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: cfg.key };
  if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;
  const body = { p_step: step, p_lang: seg.lang, p_device: seg.device, p_channel: seg.channel, p_medium: seg.medium, p_campaign: seg.campaign };
  return {
    url: `${cfg.url}/rest/v1/rpc/count_funnel_segment`,
    init: { method: "POST", headers, body: JSON.stringify(body), keepalive: true, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" },
  };
}

/**
 * Whether the first page of a tab is somebody who came to look (WCW-252): not a start of the app, and not a link with
 * somebody's times in it, which counts as link_opened.
 */
export const isVisit = (pathname: string, hash: string): boolean =>
  !/^\/app(\/|$)/.test(pathname) && !(isTogetherPath(pathname) && /^#[12]/.test(hash));
