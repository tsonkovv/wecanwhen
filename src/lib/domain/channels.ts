/**
 * Where a visit came from (WCW-079, WCW-D77). The browser works this out on
 * the device from `?s=` in the link (ads, posts, our own share links) or, with
 * no `?s=`, from whether the previous page was a search engine. Only the
 * channel name is ever counted, as an aggregate step ("from_tiktok",
 * "join_tiktok"); the link, referrer and anything about the person stay on the
 * device. No framework imports.
 */
/**
 * The founder's switch (WCW-D77). Counting channels changes what the privacy
 * page says, so nothing is counted until this is true; the privacy paragraph
 * follows the same switch.
 */
export const CHANNEL_COUNT_ON = false;

export const CHANNELS = ["tiktok", "instagram", "facebook", "reddit", "youtube", "search", "plan", "card"] as const;
export type Channel = (typeof CHANNELS)[number];

const isChannel = (s: unknown): s is Channel => typeof s === "string" && (CHANNELS as readonly string[]).includes(s);

// Hosts whose visits count as "search". Matched on the host's labels, so
// "google.cz", "www.google.com" and "search.seznam.cz" all match.
const SEARCH = [/(^|\.)google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/, /(^|\.)seznam\.cz$/, /(^|\.)bing\.com$/, /(^|\.)duckduckgo\.com$/, /(^|\.)ecosia\.org$/, /(^|\.)search\.brave\.com$/, /(^|\.)yahoo\.com$/];

/**
 * Common `utm_source` values from ad managers and link tools, mapped to our
 * channel names (WCW-166): ads and posts built with UTM tags count the same as
 * `?s=`. Anything else is ignored, like an unknown `?s=`.
 */
const UTM_SOURCES: Record<string, Channel> = {
  tiktok: "tiktok", tt: "tiktok",
  instagram: "instagram", ig: "instagram",
  facebook: "facebook", fb: "facebook", meta: "facebook", messenger: "facebook",
  reddit: "reddit",
  youtube: "youtube", yt: "youtube",
  google: "search", bing: "search", seznam: "search", duckduckgo: "search",
};

/** `search` is location.search; `referrer` is where the page load came from (arrivalReferrer); `host` is our own host. */
export function channelOf(search: string, referrer: string, host: string): Channel | null {
  const q = new URLSearchParams(search);
  const s = q.get("s")?.trim().toLowerCase();
  if (s) return isChannel(s) ? s : null;
  const utm = q.get("utm_source")?.trim().toLowerCase();
  if (utm) return isChannel(utm) ? utm : (UTM_SOURCES[utm] ?? null);
  if (!referrer) return null;
  let from: string;
  try {
    from = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!from || from === host) return null;
  return SEARCH.some((r) => r.test(from)) ? "search" : null;
}

/** The same query string without `s` or `utm_*`, so a link someone forwards doesn't carry our tag along. */
export function withoutSource(search: string): string {
  const p = new URLSearchParams(search);
  const tags = [...p.keys()].filter((k) => k === "s" || k.startsWith("utm_"));
  if (!tags.length) return search;
  for (const k of new Set(tags)) p.delete(k);
  const rest = p.toString();
  return rest ? `?${rest}` : "";
}

/** Adds our tag to a link we put in a share message ("https://wecanwhen.app/?s=plan"). */
export function tagged(origin: string, path: string, ch: Channel): string {
  return `${origin.replace(/\/$/, "")}${path}${path.includes("?") ? "&" : "?"}s=${ch}`;
}

/**
 * Where a page load came from (WCW-222). The language redirect on / (SiteLangBoot) makes our own home page the
 * referrer of /cs, /pl, /uk and /bg, so it keeps the real referrer's origin in this tab under KEPT_REFERRER_KEY.
 * The kept value counts only when this page was reached from our home page; any other load uses the browser's
 * own referrer, so a value left behind by a redirect that never finished can't follow a later visit.
 * `origin` is our own origin (location.origin).
 */
export const KEPT_REFERRER_KEY = "wcw-from";
export function arrivalReferrer(kept: string | null, referrer: string, origin: string): string {
  if (kept === null) return referrer;
  try {
    const r = new URL(referrer);
    if (r.origin === origin && r.pathname === "/") return kept;
  } catch {}
  return referrer;
}
