"use client";
/**
 * The next times together, handed to the Android app's home screen widget (WCW-208).
 *
 * The Android app is this website in Chrome (a Trusted Web Activity), so it can't read our
 * storage. Chrome gives the app a message port into the page once it has checked that the
 * site and the app belong together (/.well-known/assetlinks.json); appPort.ts catches it.
 *
 * Only times and the language are sent. No plan titles, names or space names: a home
 * screen is seen by whoever is standing there. In a normal browser no port ever arrives
 * and nothing here runs.
 */
import { appPort } from "./appPort";
import { nextTogether, type Part } from "./countdown";
import type { Lang } from "./i18n";
import type { State } from "./store";

export type FeedItem = { kind: "plan" | "free"; part: Part; start: number; end: number; allDay: boolean };
/** Read by native/android NextTogether.java. Change both together and raise `v`. */
export type Feed = { v: 1; lang: Lang; items: FeedItem[] };

/** A few in a row, so the widget moves on by itself when one has passed and the app wasn't opened. */
export const FEED_ITEMS = 4;

export function widgetFeed(s: State, now: number, lang: Lang): Feed {
  const items: FeedItem[] = [];
  let from = now;
  while (items.length < FEED_ITEMS) {
    const t = nextTogether(s, from);
    if (!t) break;
    items.push({ kind: t.kind, part: t.part, start: t.start, end: t.end, allDay: t.kind === "plan" && !!t.event.allDay });
    from = t.end;
  }
  return { v: 1, lang, items };
}

let sent: { port: MessagePort; text: string } | null = null;

/** Sends the feed when it changed, or when the port is new. Does nothing outside the Android app. */
export function updateWidget(s: State | null, lang: Lang, now = Date.now()): void {
  const port = appPort();
  if (!port || !s) return;
  const text = JSON.stringify(widgetFeed(s, now, lang));
  if (sent?.port === port && sent.text === text) return;
  port.postMessage(text);
  sent = { port, text };
}
