/**
 * Is this page open inside another app's built-in browser? (WCW-097, audit finding 01)
 *
 * A link tapped in Instagram, Facebook, Messenger, TikTok and similar apps opens in
 * that app's own browser. It keeps its own storage, so a sign-in made there is not
 * known to Safari or Chrome, and the app cannot be added to the Home Screen from it.
 * People who sign in there sign in again later. We name the app so the notice can say
 * where they are; pure and tested, the user agent is the only input.
 */
export type InAppOs = "ios" | "android" | "other";
export interface InApp { app: string; os: InAppOs }

// Order matters: Messenger's user agent also carries Facebook's markers.
const APPS: [name: string, marker: RegExp][] = [
  ["Messenger", /FBAN\/Messenger|FB_IAB\/(?:Orca|Messenger)|MessengerLite/i],
  ["Instagram", /\bInstagram\b/i],
  ["Threads", /\bBarcelona\b/],
  ["Facebook", /\bFBAN\/|\bFB_IAB\/|\bFBAV\//],
  ["TikTok", /musical_ly|BytedanceWebview|\btrill_|\bTikTok\b/i],
  ["Snapchat", /\bSnapchat\//i],
  ["LinkedIn", /\bLinkedInApp\b/i],
  ["Pinterest", /\bPinterest\//i],
  ["WeChat", /\bMicroMessenger\//i],
  ["Line", /\bLine\//],
];

export function inAppBrowser(ua: string): InApp | null {
  const hit = APPS.find(([, marker]) => marker.test(ua));
  if (!hit) return null;
  return { app: hit[0], os: /iPhone|iPad|iPod/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : "other" };
}

/**
 * Android only: a link that asks the phone to open this page in its own browser.
 * If the app refuses the hand-over, the fallback loads the same page where it is.
 * iPhone has no such link; there the app's own menu ("Open in browser") is the way.
 */
export function openInBrowserHref(url: string, os: InAppOs): string | null {
  if (os !== "android") return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const plain = `${u.origin}${u.pathname}${u.search}`;
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;S.browser_fallback_url=${encodeURIComponent(plain)};end`;
}
