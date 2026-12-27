"use client";
/**
 * Channel counter (WCW-079, WCW-D77). On the first page of a visit, works out
 * the channel on the device (src/lib/domain/channels.ts) and counts one
 * "from_<channel>"; if sign-up finishes in that same visit, one
 * "join_<channel>". The channel name is kept for this tab only (memory, plus
 * sessionStorage so a reload or a full page load on the way to sign-up keeps
 * it; WCW-166): no cookies, no IDs, nothing kept after the tab closes, and the
 * referrer never leaves the device.
 *
 * CHANNEL_COUNT_ON (domain/channels.ts) is the founder's switch: counting changes what the privacy
 * page has to say, so nothing is sent until it is true (the privacy paragraph
 * follows the same switch). The ?s= tag is always removed from the address bar.
 */
import { CHANNEL_COUNT_ON, CHANNELS, KEPT_REFERRER_KEY, arrivalReferrer, channelOf, withoutSource, type Channel } from "./domain/channels";
import { countFunnelStep, countStep } from "./togetherCount";
import { FUNNEL_COUNT_ON, isVisit, tagsOf } from "./domain/funnelCount";
import { firstPageOfVisit, rememberTags } from "./funnelCount";
import type { TogetherStep } from "./domain/togetherSteps";

let checked = false;
let arrived: Channel | null = null;
const TAB_KEY = "wcw-channel";

function remember(ch: Channel | null): void {
  try {
    if (ch) window.sessionStorage.setItem(TAB_KEY, ch);
    else window.sessionStorage.removeItem(TAB_KEY);
  } catch {}
}
/** Where this page load came from: the referrer the language redirect kept, read once, or the browser's (WCW-222). */
function cameFrom(): string {
  let kept: string | null = null;
  try {
    kept = window.sessionStorage.getItem(KEPT_REFERRER_KEY);
    if (kept !== null) window.sessionStorage.removeItem(KEPT_REFERRER_KEY);
  } catch {}
  return arrivalReferrer(kept, document.referrer, window.location.origin);
}
function recalled(): Channel | null {
  try {
    const v = window.sessionStorage.getItem(TAB_KEY);
    return v && (CHANNELS as readonly string[]).includes(v) ? (v as Channel) : null;
  } catch {
    return null;
  }
}

export function noteArrival(): void {
  if (checked || typeof window === "undefined") return;
  checked = true;
  const { search, hostname, pathname, hash } = window.location;
  const fresh = channelOf(search, cameFrom(), hostname);
  // A page load later in the same tab keeps the channel it arrived with; it was counted then.
  arrived = fresh ?? recalled();
  remember(arrived);
  // WCW-186: the first page of a tab is one visit; its link tags (channel, medium bucket, campaign tag) are
  // kept for this tab so later key steps can be split by them. Read before the tags leave the address bar.
  // The tags also where it isn't one: an answer to a link is still split by where the tab came from (WCW-252).
  if (FUNNEL_COUNT_ON && firstPageOfVisit()) {
    rememberTags({ channel: arrived, ...tagsOf(search) });
    if (isVisit(pathname, hash)) countFunnelStep("visit");
  }
  const clean = withoutSource(search);
  if (clean !== search) {
    try {
      history.replaceState(history.state, "", `${pathname}${clean}${hash}`);
    } catch {}
  }
  if (fresh && CHANNEL_COUNT_ON) countStep(`from_${fresh}` as TogetherStep);
}

/** Call once sign-up has finished. Counts only if this visit came from a channel. */
export function noteSignUp(): void {
  if (arrived && CHANNEL_COUNT_ON) countStep(`join_${arrived}` as TogetherStep);
  arrived = null;
  if (typeof window !== "undefined") remember(null);
}

/** For the search intent pages. */
export function notePage(step: Extract<TogetherStep, `page_${string}`>): void {
  if (CHANNEL_COUNT_ON) countStep(step);
}
