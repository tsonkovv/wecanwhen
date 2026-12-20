/**
 * Aggregate counts for calendar import v1 (WCW-198), same rules as the funnel counter
 * (WCW-D49, WCW-D110): one more number per day for an event and a few fixed-list values,
 * worked out on the device. Never a file name, a title, a date or time of an event, a
 * calendar name or anything that identifies a person or device. No framework imports.
 */
import type { Device, SegmentLang } from "./funnelCount";

/**
 * Founder's switch. Off until Plamen's legal yes on the privacy sentence in
 * product/PRIVACY-DIFF-CALENDAR-IMPORT.md: that PR adds the sentence to /privacy and sets this
 * to true in the same change. Also needs FUNNEL_COUNT_ON and migration 20261220153000 applied.
 */
export const IMPORT_COUNT_ON: boolean = false;

export const IMPORT_EVENTS = ["import_started", "import_preview_shown", "import_completed", "import_failed", "import_deleted", "ics_exported"] as const;
export type ImportEvent = (typeof IMPORT_EVENTS)[number];
export const IMPORT_COUNT_SOURCES = ["ics", "csv", "none"] as const;
export const IMPORT_BUCKETS = ["0", "1-9", "10-49", "50-199", "200+", "none"] as const;
export const IMPORT_REASONS = ["none", "not_calendar", "too_big", "too_many", "empty", "not_csv", "no_busy", "other"] as const;
export type ImportReason = (typeof IMPORT_REASONS)[number];

export interface ImportCount {
  event: ImportEvent;
  source: (typeof IMPORT_COUNT_SOURCES)[number];
  bucket: (typeof IMPORT_BUCKETS)[number];
  weeks: 0 | 4 | 8 | 12;
  reason: ImportReason;
  lang: SegmentLang;
  device: Device;
}

const has = <T extends string | number>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

export function validCount(c: ImportCount): boolean {
  return has(IMPORT_EVENTS, c.event) && has(IMPORT_COUNT_SOURCES, c.source) && has(IMPORT_BUCKETS, c.bucket) && has([0, 4, 8, 12] as const, c.weeks) && has(IMPORT_REASONS, c.reason) && has(["en", "cs", "pl", "uk", "bg"] as const, c.lang) && has(["phone", "tablet", "desktop"] as const, c.device);
}

/** The one request: only the fixed-list values above. Pure, so tests can read the payload. */
export function importCountRequest(cfg: { url: string; key: string }, c: ImportCount): { url: string; init: RequestInit } {
  if (!validCount(c)) throw new Error("unknown import count");
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: cfg.key };
  if (cfg.key.startsWith("eyJ")) headers.Authorization = `Bearer ${cfg.key}`;
  const body = { p_event: c.event, p_source: c.source, p_bucket: c.bucket, p_weeks: c.weeks, p_reason: c.reason, p_lang: c.lang, p_device: c.device };
  return {
    url: `${cfg.url}/rest/v1/rpc/count_import_event`,
    init: { method: "POST", headers, body: JSON.stringify(body), keepalive: true, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" },
  };
}
