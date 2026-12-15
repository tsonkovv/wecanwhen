"use client";
/**
 * Channel counter (WCW-079, WCW-D77). On the first page of a visit, works out
 * the channel on the device (src/lib/domain/channels.ts) and counts one
 * "from_<channel>"; if sign-up finishes in that same visit, one
 * "join_<channel>". The channel is kept only in memory for this tab: no
 * cookies, no storage, no IDs, and the referrer never leaves the device.
 *
 * CHANNEL_COUNT_ON (domain/channels.ts) is the founder's switch: counting changes what the privacy
 * page has to say, so nothing is sent until it is true (the privacy paragraph
 * follows the same switch). The ?s= tag is always removed from the address bar.
 */
import { CHANNEL_COUNT_ON, channelOf, withoutSource, type Channel } from "./domain/channels";
import { countStep } from "./togetherCount";
import type { TogetherStep } from "./domain/togetherSteps";

let checked = false;
let arrived: Channel | null = null;

export function noteArrival(): void {
  if (checked || typeof window === "undefined") return;
  checked = true;
  const { search, hostname, pathname, hash } = window.location;
  arrived = channelOf(search, document.referrer, hostname);
  const clean = withoutSource(search);
  if (clean !== search) {
    try {
      history.replaceState(history.state, "", `${pathname}${clean}${hash}`);
    } catch {}
  }
  if (arrived && CHANNEL_COUNT_ON) countStep(`from_${arrived}` as TogetherStep);
}

/** Call once sign-up has finished. Counts only if this visit came from a channel. */
export function noteSignUp(): void {
  if (arrived && CHANNEL_COUNT_ON) countStep(`join_${arrived}` as TogetherStep);
  arrived = null;
}

/** For the search intent pages. */
export function notePage(step: Extract<TogetherStep, `page_${string}`>): void {
  if (CHANNEL_COUNT_ON) countStep(step);
}
